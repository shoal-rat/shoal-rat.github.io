// The postcard never leaves the page except when its author downloads it.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const labels = () => window.locales[document.documentElement.lang];
  const stops = [
    {note:"cafeNote", entry:"cocoa-seat"},
    {note:"passNote", entry:"paper-star"},
    {note:"lightNote", entry:"borrowed-light"}
  ];
  const markers = [...document.querySelectorAll("[data-stop]")];
  let selected = 0;
  function visit(n) {
    selected = n;
    markers.forEach(el => el.setAttribute("aria-pressed",String(Number(el.dataset.stop) === n)));
    $("stop-note").textContent = labels()[stops[n].note];
    $("stop-story").href = "#"+stops[n].entry;
  }
  markers.forEach(el => el.onclick = () => visit(Number(el.dataset.stop)));
  visit(0);

  const canvas = $("postcard");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    $("flip").hidden = true;
    const fallback = () => {
      visit(selected);
      if ($("tale-next").hash === "#postcard") $("tale-next").href = "#map";
    };
    fallback();
    document.addEventListener("rin-language",fallback);
    window.addEventListener("hashchange",fallback);
    return;
  }
  const ink = "#263e58", copper = "#a04420";
  const marks = [];
  let stroke = null, pointer = null;
  let cursor = [360,180], keyboard = false;
  function star(x,y,r,color) {
    ctx.beginPath();
    for (let i=0; i<10; i++) {
      const a = Math.PI*(i/5-.5);
      const d = i%2===0 ? r : r*.42;
      ctx.lineTo(x+Math.cos(a)*d,y+Math.sin(a)*d);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  function pen(points) {
    if (points.length === 1) return star(...points[0],10,copper);
    ctx.lineWidth = 2;
    ctx.strokeStyle = ink;
    ctx.beginPath();
    for (const point of points) ctx.lineTo(...point);
    ctx.stroke();
  }
  function paint(showCursor = keyboard) {
    ctx.setTransform(2,0,0,2,0,0);
    ctx.fillStyle = "#f7ead0";
    ctx.fillRect(0,0,720,360);
    ctx.fillStyle = "#cbb999";
    for (let x=24;x<714;x+=16) for (let y=32;y<351;y+=16) ctx.fillRect(x,y,1.2,1.2);
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = "#caa881";
    ctx.strokeRect(10,10,700,340);
    ctx.save();
    ctx.translate(653,59);
    ctx.rotate(.15);
    ctx.fillStyle = "#f9e4bb";
    ctx.fillRect(-27,-32,54,64);
    ctx.setLineDash([2,3]);
    ctx.strokeStyle = copper;
    ctx.lineWidth = 2;
    ctx.strokeRect(-28,-33,56,66);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(0,-3,11,0,Math.PI*2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0,-3,22,4,-.34,0,Math.PI*2);
    ctx.stroke();
    star(11,-21,4,copper);
    ctx.fillStyle = ink;
    ctx.font = "10px Georgia,serif";
    ctx.textAlign = "center";
    ctx.fillText("TITAN",0,23);
    ctx.restore();
    ctx.fillStyle = ink;
    ctx.font = "italic 16px Georgia,serif";
    ctx.fillText("Rin’s Window   /   Titan",25,331);
    for (const mark of marks) pen(mark);
    if (stroke) pen(stroke);
    if (showCursor) {
      ctx.beginPath();
      ctx.arc(...cursor,14,0,Math.PI*2);
      ctx.strokeStyle = copper;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  function status() {
    $("undo").disabled = $("save").disabled = !marks.length;
    $("ink-status").textContent = marks.length ? labels().drawn.replace("{n}",marks.length) : "";
  }
  function commit(mark) {
    if (marks.length >= 300) {
      paint();
      $("ink-status").textContent = labels().fullCard;
      return;
    }
    marks.push(mark);
    paint();
    status();
  }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX-rect.left)*720/rect.width,(event.clientY-rect.top)*360/rect.height];
  }
  canvas.addEventListener("pointerdown",event => {
    if (pointer!==null || event.button!==0) return;
    keyboard = false;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    stroke = [point(event)];
    paint();
  });
  canvas.addEventListener("pointermove",event => {
    if (event.pointerId!==pointer || stroke.length>=1500) return;
    const [x,y] = point(event), [px,py] = stroke[stroke.length-1];
    if (Math.hypot(x-px,y-py) < (stroke.length===1 ? 4 : 1)) return;
    stroke.push([x,y]);
    paint();
  });
  function release(event) {
    if (event.pointerId!==pointer) return;
    const mark = stroke;
    stroke = pointer = null;
    if (event.type==="pointerup") commit(mark);
    else paint();
  }
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) canvas.addEventListener(type,release);
  canvas.addEventListener("keydown",event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = {ArrowUp:[0,-12],ArrowDown:[0,12],ArrowLeft:[-12,0],ArrowRight:[12,0]}[event.key];
    if (!step && event.key!==" " && event.key!=="Enter") return;
    event.preventDefault();
    keyboard = true;
    if (!step) { if (!event.repeat) commit([[...cursor]]); return; }
    cursor = cursor.map((v,i)=>Math.max(16,Math.min(i?344:704,v+step[i])));
    paint();
  });
  canvas.onblur = () => { keyboard = false; paint(); };
  $("undo").onclick = () => { marks.pop(); paint(); status(); };
  $("save").onclick = () => {
    paint(false);
    canvas.toBlob(blob => {
      if (!blob) { $("ink-status").textContent = labels().saveError; return; }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "titan-postcard.png";
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }, "image/png");
  };
  function turn(back) {
    $("chart").hidden = $("trip").hidden = back;
    $("reverse").hidden = $("drawing").hidden = !back;
    if (back) { paint(); status(); canvas.focus({preventScroll:true}); }
    else $("flip").focus({preventScroll:true});
    if (window.matchMedia("(max-width:920px)").matches) $("map").scrollIntoView({block:"start"});
  }
  $("flip").onclick = () => turn(true);
  $("turn").onclick = () => {
    if (location.hash === "#postcard") history.replaceState(null,"","#map");
    turn(false);
  };
  function openCard() {
    if (location.hash === "#postcard") {
      turn(true);
      $("map").scrollIntoView();
    }
  }
  window.addEventListener("hashchange",openCard);
  openCard();
  document.addEventListener("rin-language",()=>{visit(selected);status();});
})();
