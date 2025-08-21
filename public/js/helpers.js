function $(sel, root=document){ return root.querySelector(sel); }
function $all(sel, root=document){ return Array.from(root.querySelectorAll(sel)); }
function fmtDate(d) { return new Date(d).toLocaleDateString(); }
function el(tag, cls){ const e = document.createElement(tag); if (cls) e.className=cls; return e; }
