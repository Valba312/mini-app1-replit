"use strict";

require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const { Telegraf, Markup } = require("telegraf");

const { load, save, nextId } = require("./storage");
const { telegramAuthMiddleware } = require("./util/telegramAuth");

// -------------------- ENV --------------------
const PORT = Number(process.env.PORT || 3000);
const ADMIN_SECRET = process.env.ADMIN_SECRET || "change-me-strong";
const WEBAPP_URL = process.env.WEBAPP_URL || `http://localhost:${PORT}`;
const BOT_TOKEN = process.env.BOT_TOKEN;

// -------------------- APP --------------------
const app = express();
app.disable("x-powered-by");

app.use(express.json({ limit: "1mb" }));
app.use(cors({ origin: "*" }));

// Раздача статики из /public (корень сайта)
const PUBLIC_DIR = path.join(__dirname, "public");
app.use(express.static(PUBLIC_DIR));

// Явно пробрасываем /icons (на случай ошибок со статиками)
app.use("/icons", express.static(path.join(PUBLIC_DIR, "icons")));

// root и /admin (SPA)
app.get("/", (_req, res) => res.sendFile(path.join(PUBLIC_DIR, "index.html")));
app.get("/admin", (_req, res) =>
  res.sendFile(path.join(PUBLIC_DIR, "admin.html")),
);

// health
app.get("/health", (_req, res) => res.json({ ok: true }));

// -------------------- BOT --------------------
let bot = null;
if (!BOT_TOKEN) {
  console.warn(
    "⚠️  BOT_TOKEN is not set. Bot features and WebApp auth verification will not work.",
  );
} else {
  bot = new Telegraf(BOT_TOKEN);

  function ensureUserByTelegram(telegramUser) {
    const db = load();
    let user = db.users.find((u) => u.telegram_id === telegramUser.id);
    if (!user) {
      user = {
        id: nextId(db.users),
        telegram_id: telegramUser.id,
        name:
          [telegramUser.first_name, telegramUser.last_name]
            .filter(Boolean)
            .join(" ") || "User",
        username: telegramUser.username || null,
        email: null,
        phone: null,
        language: telegramUser.language_code || "en",
        is_admin: false,
        created_at: Date.now(),
      };
      db.users.push(user);
      save(db);
    }
    return user;
  }

  async function sendNotification(userId, text, buttons = null) {
    try {
      const db = load();
      const user = db.users.find((u) => u.id === userId);
      if (!user?.telegram_id) return;
      await bot.telegram.sendMessage(
        user.telegram_id,
        text,
        buttons || undefined,
      );
    } catch (e) {
      console.error("sendNotification failed:", e.message);
    }
  }

  // Экспортируем вспомогалки в app.locals, чтобы использовать ниже
  app.locals.ensureUserByTelegram = ensureUserByTelegram;
  app.locals.sendNotification = sendNotification;

  bot.start(async (ctx) => {
    const tgUser = ctx.from;
    ensureUserByTelegram(tgUser);
    const keyboard = Markup.keyboard([
      [Markup.button.webApp("Открыть Bayhan", WEBAPP_URL)],
    ]).resize();
    await ctx.reply(
      "Добро пожаловать в Bayhan Mini-App! Нажмите кнопку ниже, чтобы открыть приложение.",
      keyboard,
    );
  });

  bot.command("link", async (ctx) => {
    const keyboard = Markup.inlineKeyboard([
      Markup.button.webApp("Открыть WebApp", WEBAPP_URL),
    ]);
    await ctx.reply("Откройте Mini-App в веб-интерфейсе Telegram.", keyboard);
  });

  bot.on("callback_query", async (ctx) => {
    const data = String(ctx.callbackQuery?.data || "");
    const db = load();

    if (
      data.startsWith("admin_confirm_booking_") ||
      data.startsWith("admin_reject_booking_")
    ) {
      const id = Number(
        data
          .replace("admin_confirm_booking_", "")
          .replace("admin_reject_booking_", ""),
      );
      const b = db.bookings.find((x) => x.id === id);
      if (b) {
        b.status = data.startsWith("admin_confirm_booking_")
          ? "confirmed"
          : "rejected";
        save(db);
        await ctx.answerCbQuery(
          b.status === "confirmed" ? "Подтверждено" : "Отклонено",
        );
        app.locals.sendNotification?.(
          b.user_id,
          b.status === "confirmed"
            ? "✅ Ваша бронь подтверждена."
            : "❌ Ваша бронь отклонена.",
        );
      } else {
        await ctx.answerCbQuery("Не найдено");
      }
      return;
    }

    if (data.startsWith("ex_accept_") || data.startsWith("ex_reject_")) {
      const id = Number(
        data.replace("ex_accept_", "").replace("ex_reject_", ""),
      );
      const ex = db.exchanges.find((e) => e.id === id);
      if (ex) {
        if (data.startsWith("ex_accept_")) {
          ex.status = "confirmed";
          const reqBooking = db.bookings.find(
            (b) => b.id === ex.requester_booking_id,
          );
          const targetSlot = db.slots.find((s) => s.id === ex.target_slot_id);
          const newBooking = {
            id: nextId(db.bookings),
            user_id: ex.requester_id,
            property_id: targetSlot.property_id,
            slot_id: targetSlot.id,
            status: "confirmed",
            exchanged_from: reqBooking?.id,
            created_at: Date.now(),
          };
          db.bookings.push(newBooking);
          if (reqBooking) reqBooking.status = "cancelled";
          save(db);
          await ctx.answerCbQuery("Обмен подтверждён");
          app.locals.sendNotification?.(
            ex.requester_id,
            "✅ Ваш обмен подтвержден. Календарь обновлён.",
          );
          app.locals.sendNotification?.(
            ex.responder_id,
            "✅ Вы подтвердили обмен. Спасибо!",
          );
        } else {
          ex.status = "rejected";
          save(db);
          await ctx.answerCbQuery("Обмен отклонён");
          app.locals.sendNotification?.(
            ex.requester_id,
            "❌ Ваш обмен отклонён.",
          );
        }
      } else {
        await ctx.answerCbQuery("Не найдено");
      }
      return;
    }

    await ctx.answerCbQuery();
  });

  bot
    .launch()
    .then(() => console.log("🤖 Bot started (long polling)."))
    .catch((err) => console.error("Bot launch failed:", err));

  process.once("SIGINT", () => bot.stop("SIGINT"));
  process.once("SIGTERM", () => bot.stop("SIGTERM"));
}

// -------------------- API (WebApp) --------------------
// Если нет бота/проверки — всё равно разрешим работу в DEV
app.use("/api", telegramAuthMiddleware);

// helper из бота
const ensureUserByTelegram =
  app.locals.ensureUserByTelegram ||
  function fallbackEnsure(tgUser) {
    const db = load();
    let user = db.users.find((u) => u.telegram_id === tgUser.id);
    if (!user) {
      user = {
        id: nextId(db.users),
        telegram_id: tgUser.id,
        name:
          [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ") ||
          "User",
        username: tgUser.username || null,
        email: null,
        phone: null,
        language: tgUser.language_code || "en",
        is_admin: false,
        created_at: Date.now(),
      };
      db.users.push(user);
      save(db);
    }
    return user;
  };

async function sendNotification(userId, text, buttons) {
  return app.locals.sendNotification?.(userId, text, buttons);
}

app.get("/api/me", (req, res) => {
  const db = load();
  const tg = req.tgUser;
  const user = ensureUserByTelegram(tg);
  const ownerships = db.ownerships
    .filter((o) => o.user_id === user.id)
    .map((o) => ({
      ...o,
      property: db.properties.find((p) => p.id === o.property_id) || null,
    }));
  res.json({ ok: true, user, ownerships });
});

app.get("/api/properties", (req, res) => {
  const db = load();
  const { country, capacity, q } = req.query;
  let list = db.properties.slice();
  if (country)
    list = list.filter((p) =>
      (p.location || "").toLowerCase().includes(String(country).toLowerCase()),
    );
  if (capacity)
    list = list.filter((p) => (p.capacity || 0) >= Number(capacity));
  if (q)
    list = list.filter((p) =>
      (p.title + " " + (p.description || ""))
        .toLowerCase()
        .includes(String(q).toLowerCase()),
    );
  res.json({ ok: true, items: list });
});

app.get("/api/properties/:id", (req, res) => {
  const db = load();
  const p = db.properties.find((p) => p.id === Number(req.params.id));
  if (!p) return res.status(404).json({ ok: false, error: "not_found" });
  res.json({ ok: true, item: p });
});

app.get("/api/calendar/:propertyId", (req, res) => {
  const db = load();
  const propertyId = Number(req.params.propertyId);
  const slots = db.slots
    .filter((s) => s.property_id === propertyId)
    .sort((a, b) => new Date(a.week_start) - new Date(b.week_start));
  const withStatus = slots.map((s) => {
    const booking = db.bookings.find(
      (b) => b.slot_id === s.id && ["pending", "confirmed"].includes(b.status),
    );
    let status = s.blocked ? "blocked" : booking ? booking.status : "available";
    if (s.is_priority) status = status === "available" ? "priority" : status;
    return { ...s, status };
  });
  res.json({ ok: true, items: withStatus });
});

app.post("/api/book", (req, res) => {
  const db = load();
  const user = ensureUserByTelegram(req.tgUser);
  const { propertyId, slotId, holidayRequest, date_from, date_to } = req.body || {};
  const slot = db.slots.find(
    (s) => s.id === Number(slotId) && s.property_id === Number(propertyId),
  );
  if (!slot) return res.status(400).json({ ok: false, error: "invalid_slot" });
  const existing = db.bookings.find(
    (b) => b.slot_id === slot.id && ["pending", "confirmed"].includes(b.status),
  );
  if (existing)
    return res.status(409).json({ ok: false, error: "already_booked" });

  const booking = {
    id: nextId(db.bookings),
    user_id: ensureUserByTelegram(req.tgUser).id,
    property_id: Number(propertyId),
    slot_id: slot.id,
    status: "pending",
    holiday_request: !!holidayRequest,
    created_at: Date.now(),
  };
  db.bookings.push(booking);
  save(db);

  sendNotification(
    booking.user_id,
    `📝 Заявка на бронирование отправлена. Неделя: ${slot.week_start} — ${slot.week_end}.`,
  );
  const admins = db.users.filter((u) => u.is_admin);
  for (const a of admins) {
    sendNotification(
      a.id,
      `📥 Новая заявка на бронирование от @${db.users.find((u) => u.id === booking.user_id)?.username || "пользователя"} по объекту #${propertyId}. Неделя: ${slot.week_start}.`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "Подтвердить",
                callback_data: `admin_confirm_booking_${booking.id}`,
              },
              {
                text: "Отклонить",
                callback_data: `admin_reject_booking_${booking.id}`,
              },
            ],
          ],
        },
      },
    );
  }

  res.json({ ok: true, booking });
});

app.get("/api/requests", (req, res) => {
  const db = load();
  const user = ensureUserByTelegram(req.tgUser);
  const list = db.bookings
    .filter((b) => b.user_id === user.id)
    .map((b) => ({ ...b, slot: db.slots.find((s) => s.id === b.slot_id) }))
    .sort((a, b) => b.created_at - a.created_at);
  res.json({ ok: true, items: list });
});

app.post("/api/exchange", (req, res) => {
  const db = load();
  const user = ensureUserByTelegram(req.tgUser);
  const { myBookingId, targetPropertyId, targetSlotId, message } =
    req.body || {};
  const myBooking = db.bookings.find(
    (b) =>
      b.id === Number(myBookingId) &&
      b.user_id === user.id &&
      b.status === "confirmed",
  );
  if (!myBooking)
    return res.status(400).json({ ok: false, error: "invalid_my_booking" });
  const targetSlot = db.slots.find(
    (s) =>
      s.id === Number(targetSlotId) &&
      s.property_id === Number(targetPropertyId),
  );
  if (!targetSlot)
    return res.status(400).json({ ok: false, error: "invalid_target_slot" });

  const owners = db.ownerships.filter(
    (o) => o.property_id === Number(targetPropertyId),
  );
  const counter = owners.find((o) => o.user_id !== user.id);
  if (!counter)
    return res.status(400).json({ ok: false, error: "no_counterparty" });

  const ex = {
    id: nextId(db.exchanges),
    requester_id: user.id,
    responder_id: counter.user_id,
    requester_booking_id: myBooking.id,
    target_property_id: Number(targetPropertyId),
    target_slot_id: targetSlot.id,
    status: "pending",
    message: message || null,
    created_at: Date.now(),
  };
  db.exchanges.push(ex);
  save(db);

  const mySlot = db.slots.find((s) => s.id === myBooking.slot_id);
  sendNotification(
    counter.user_id,
    `🔁 Новый запрос на обмен: их неделя ${mySlot.week_start} — ${mySlot.week_end} на вашу ${targetSlot.week_start} — ${targetSlot.week_end}.`,
    {
      reply_markup: {
        inline_keyboard: [
          [
            { text: "Принять обмен", callback_data: `ex_accept_${ex.id}` },
            { text: "Отклонить", callback_data: `ex_reject_${ex.id}` },
          ],
        ],
      },
    },
  );

  res.json({ ok: true, exchange: ex });
});

app.get("/api/exchanges", (req, res) => {
  const db = load();
  const user = ensureUserByTelegram(req.tgUser);
  const list = db.exchanges
    .filter((e) => e.requester_id === user.id || e.responder_id === user.id)
    .map((e) => {
      const reqUser = db.users.find((u) => u.id === e.requester_id);
      const resUser = db.users.find((u) => u.id === e.responder_id);
      const myBooking = db.bookings.find(
        (b) => b.id === e.requester_booking_id,
      );
      const mySlot = myBooking
        ? db.slots.find((s) => s.id === myBooking.slot_id)
        : null;
      const targetSlot = db.slots.find((s) => s.id === e.target_slot_id);
      return {
        ...e,
        requester: reqUser,
        responder: resUser,
        mySlot,
        targetSlot,
      };
    })
    .sort((a, b) => b.created_at - a.created_at);
  res.json({ ok: true, items: list });
});

app.post("/api/exchanges/:id/respond", (req, res) => {
  const db = load();
  const user = ensureUserByTelegram(req.tgUser);
  const ex = db.exchanges.find((e) => e.id === Number(req.params.id));
  if (!ex) return res.status(404).json({ ok: false, error: "not_found" });
  if (ex.responder_id !== user.id)
    return res.status(403).json({ ok: false, error: "not_allowed" });

  const { decision } = req.body || {};
  if (decision === "accept") {
    ex.status = "confirmed";
    const reqBooking = db.bookings.find(
      (b) => b.id === ex.requester_booking_id,
    );
    const targetSlot = db.slots.find((s) => s.id === ex.target_slot_id);
    const newBooking = {
      id: nextId(db.bookings),
      user_id: ex.requester_id,
      property_id: targetSlot.property_id,
      slot_id: targetSlot.id,
      status: "confirmed",
      exchanged_from: reqBooking?.id,
      created_at: Date.now(),
    };
    db.bookings.push(newBooking);
    if (reqBooking) reqBooking.status = "cancelled";
    save(db);
    sendNotification(
      ex.requester_id,
      "✅ Ваш обмен подтвержден. Календарь обновлён.",
    );
    sendNotification(ex.responder_id, "✅ Вы подтвердили обмен. Спасибо!");
  } else {
    ex.status = "rejected";
    save(db);
    sendNotification(ex.requester_id, "❌ Ваш обмен отклонён.");
  }
  res.json({ ok: true, exchange: ex });
});

app.get("/api/history", (req, res) => {
  const db = load();
  const user = ensureUserByTelegram(req.tgUser);
  const bookings = db.bookings
    .filter((b) => b.user_id === user.id)
    .map((b) => ({
      ...b,
      slot: db.slots.find((s) => s.id === b.slot_id),
      property: db.properties.find((p) => p.id === b.property_id),
    }));
  const exchanges = db.exchanges.filter(
    (e) => e.requester_id === user.id || e.responder_id === user.id,
  );
  res.json({ ok: true, bookings, exchanges });
});

app.post("/api/profile", (req, res) => {
  const db = load();
  const user = ensureUserByTelegram(req.tgUser);
  const { name, email, phone, language } = req.body || {};
  const u = db.users.find((u) => u.id === user.id);
  if (name) u.name = name;
  if (email) u.email = email;
  if (phone) u.phone = phone;
  if (language) u.language = language;
  save(db);
  res.json({ ok: true, user: u });
});

// -------------------- Admin --------------------
function adminGuard(req, res, next) {
  if (req.header("x-admin-secret") !== ADMIN_SECRET) {
    return res.status(401).json({ ok: false, error: "admin_unauthorized" });
  }
  next();
}

app.get("/api/admin/users", adminGuard, (_req, res) =>
  res.json({ ok: true, items: load().users }),
);

app.post("/api/admin/ownerships", adminGuard, (req, res) => {
  const db = load();
  const { userId, propertyId, share = "1/8" } = req.body || {};
  const exists = db.ownerships.find(
    (o) => o.user_id === Number(userId) && o.property_id === Number(propertyId),
  );
  if (exists) return res.json({ ok: true, item: exists, note: "exists" });
  const o = {
    id: nextId(db.ownerships),
    user_id: Number(userId),
    property_id: Number(propertyId),
    share,
  };
  db.ownerships.push(o);
  save(db);
  res.json({ ok: true, item: o });
});

app.post("/api/admin/properties", adminGuard, (req, res) => {
  const db = load();
  const {
    id,
    title,
    location,
    rooms,
    area,
    status_share,
    manager_contact,
    lat,
    lng,
    gallery,
    capacity,
    description,
  } = req.body || {};
  if (id) {
    const p = db.properties.find((p) => p.id === Number(id));
    if (!p) return res.status(404).json({ ok: false, error: "not_found" });
    Object.assign(p, {
      title,
      location,
      rooms,
      area,
      status_share,
      manager_contact,
      lat,
      lng,
      gallery,
      capacity,
      description,
    });
    save(db);
    return res.json({ ok: true, item: p });
  } else {
    const p = {
      id: nextId(db.properties),
      title,
      location,
      rooms,
      area,
      status_share,
      manager_contact,
      lat,
      lng,
      gallery,
      capacity,
      description,
    };
    db.properties.push(p);
    save(db);
    return res.json({ ok: true, item: p });
  }
});

app.post("/api/admin/slots/generate", adminGuard, (req, res) => {
  const db = load();
  const {
    propertyId,
    startDate,
    weeks = 12,
    priorityWeeks = [],
  } = req.body || {};
  const pid = Number(propertyId);
  const start = new Date(startDate);
  const added = [];
  for (let i = 0; i < weeks; i++) {
    const ws = new Date(start.getTime());
    ws.setDate(ws.getDate() + i * 7);
    const we = new Date(ws.getTime());
    we.setDate(we.getDate() + 6);
    const iso = (d) => d.toISOString().slice(0, 10);
    const slot = {
      id: nextId(db.slots),
      property_id: pid,
      week_start: iso(ws),
      week_end: iso(we),
      is_priority: priorityWeeks.includes(i + 1),
      blocked: false,
    };
    db.slots.push(slot);
    added.push(slot);
  }
  save(db);
  res.json({ ok: true, added });
});

app.post("/api/admin/slots/:id/block", adminGuard, (req, res) => {
  const db = load();
  const slot = db.slots.find((s) => s.id === Number(req.params.id));
  if (!slot) return res.status(404).json({ ok: false, error: "not_found" });
  slot.blocked = !!req.body.blocked;
  save(db);
  res.json({ ok: true, item: slot });
});

app.post("/api/admin/bookings/:id/decision", adminGuard, (req, res) => {
  const db = load();
  const b = db.bookings.find((x) => x.id === Number(req.params.id));
  if (!b) return res.status(404).json({ ok: false, error: "not_found" });
  b.status = req.body?.decision === "confirm" ? "confirmed" : "rejected";
  save(db);
  sendNotification(
    b.user_id,
    b.status === "confirmed"
      ? "✅ Ваша бронь подтверждена."
      : "❌ Ваша бронь отклонена.",
  );
  res.json({ ok: true, item: b });
});
// --- DEV SEED: создаёт базовые данные, если БД пуста (работает когда DEV_BYPASS=true)
function bootstrapDev() {
  try {
    if (process.env.DEV_BYPASS !== 'true') return;
    const db = load();

    // 1) фиктивный dev-пользователь (как будто пришёл из Telegram)
    let user = db.users.find(u => u.telegram_id === 1);
    if (!user) {
      user = {
        id: nextId(db.users),
        telegram_id: 1,
        name: 'Dev User',
        username: 'dev',
        language: 'ru',
        is_admin: true,
        created_at: Date.now()
      };
      db.users.push(user);
    }

    // 2) property #1
    let prop = db.properties.find(p => p.id === 1);
    if (!prop) {
      prop = {
        id: 1,
        title: 'Villa Fir',
        location: 'Via 4 Novembre, 58',
        rooms: 12,
        area: 400,
        status_share: '1/8 совладения',
        manager_contact: 'Anna A',
        lat: 43.7732,
        lng: 7.5048,
        gallery: [
          '/assets/photos/hero.jpg', // положи файл или оставь – ниже есть запасной URL на фронте
          'https://images.unsplash.com/photo-1505691723518-36a5ac3b2d90',
          'https://images.unsplash.com/photo-1505691938895-1758d7feb511'
        ],
        capacity: 8,
        description: 'Seaside villa'
      };
      db.properties.push(prop);
    }

    // 3) владение текущего пользователя
    if (!db.ownerships.find(o => o.user_id === user.id && o.property_id === prop.id)) {
      db.ownerships.push({ id: nextId(db.ownerships), user_id: user.id, property_id: prop.id, share: '1/8' });
    }

    // 4) 12 недель слотов от ближайшего понедельника
    const hasSlots = db.slots.some(s => s.property_id === prop.id);
    if (!hasSlots) {
      const start = new Date();
      // к ближайшему понедельнику
      const day = (start.getDay() + 6) % 7;
      start.setDate(start.getDate() - day);
      for (let i = 0; i < 12; i++) {
        const ws = new Date(start.getTime()); ws.setDate(ws.getDate() + i * 7);
        const we = new Date(ws.getTime()); we.setDate(we.getDate() + 6);
        const iso = d => d.toISOString().slice(0, 10);
        db.slots.push({
          id: nextId(db.slots),
          property_id: prop.id,
          week_start: iso(ws),
          week_end: iso(we),
          is_priority: (i % 4) === 1,
          blocked: false
        });
      }
    }

    save(db);
    console.log('🧪 DEV bootstrap: seeded default user/property/slots');
  } catch (e) {
    console.error('DEV bootstrap failed:', e);
  }
}
// -------------------- START --------------------
app.listen(PORT, () => {
  console.log(`🚀 Bayhan Mini-App server at ${PORT}`);
  console.log(`🌐 Web: ${WEBAPP_URL}`);
  console.log(`📦 Static served from: ${PUBLIC_DIR}`);
});
