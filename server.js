const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const os = require("os");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" }, maxHttpBufferSize: 1e6 });
app.use(express.static("public"));
app.get("/health", (_, res) => res.json({ ok: true, games: Object.keys(rooms).length }));

const PORT = Number(process.env.PORT || 3000);
const ADMIN_PIN = process.env.ADMIN_PIN || "2520";
const rooms = {};
const MAX_PLAYERS = 100;

const makeCode = () => crypto.randomBytes(3).toString("hex").toUpperCase();
const newToken = () => crypto.randomBytes(16).toString("hex");
const cleanName = s => String(s || "").trim().replace(/[<>]/g, "").slice(0, 20);
function createRoom(game) {
  let code; do { code = makeCode(); } while (rooms[code]);
  rooms[code] = {
    code, game, players: {}, started: false, ended: false, round: 0,
    news: "Piyasa açılmayı bekliyor.", history: [], settings: {}
  };
  return rooms[code];
}
function publicRoom(r) {
  return {
    code:r.code, game:r.game, started:r.started, ended:r.ended, round:r.round,
    news:r.news, sharePrice:r.sharePrice, prices:r.prices, history:r.history.slice(-8), log:r.log,
    players:Object.values(r.players).map(p=>({id:p.id,name:p.name,cash:p.cash,portfolio:p.portfolio,netWorth:netWorth(r,p),joinedAt:p.joinedAt})).sort((a,b)=>b.netWorth-a.netWorth)
  };
}
function netWorth(r,p) {
  if (r.game==="race") return p.cash + Object.entries(p.portfolio).reduce((s,[k,v])=>s+v*(r.prices?.[k]||0),0);
  return p.cash + p.shares*(r.sharePrice||10);
}
function emitRoom(r) { io.to(r.code).emit("state", publicRoom(r)); }
function addHistory(r, msg) { r.history.push({time:new Date().toLocaleTimeString("tr-TR"),msg}); }
// Big Investment Race: yüzdeler, piyasa talebi, senaryo geçmişi ve gizli plan
const ASSETS=["HISSE","ALTIN","TAHVIL","FON","NAKIT"];
const cleanPct = v => Number.isFinite(Number(v)) ? Math.min(500,Math.max(-90,Number(v))) : 0;
const cleanChanges = c => Object.fromEntries(ASSETS.map(k=>[k,cleanPct(c?.[k])]));
// Talep etkisi: son turdan beri net alım tutarı / oyuncuların toplam başlangıç sermayesi x güç (en fazla ±%10)
function demandPct(r,key,power) {
  const capital=Object.keys(r.players).length*1000000;
  if(key==="NAKIT"||!capital) return 0;
  return Math.round(Math.min(10,Math.max(-10,(r.flow?.[key]||0)/capital*power))*100)/100;
}
function publishRace(r,text,changes,demand) {
  const power=[0,10,20].includes(Number(demand))?Number(demand):10;
  const news=cleanChanges(changes), rows={};
  for(const key of Object.keys(r.prices)) {
    const before=r.prices[key], d=demandPct(r,key,power);
    r.prices[key]=Math.max(1,Math.round(before*(1+news[key]/100)*(1+d/100)*100)/100);
    rows[key]={news:news[key],demand:d,before,after:r.prices[key]};
  }
  r.round++; r.news=String(text||"Piyasa güncellendi.").slice(0,240); r.flow={};
  r.log=[...(r.log||[]),{round:r.round,news:r.news,rows}].slice(-30);
  addHistory(r,r.news);
}
function initGame(r) {
  r.log=[]; r.flow={};
  if (r.game==="ipo") {
    r.sharePrice=10; r.ipoPrice=10; r.companyCash=0; r.fee=0.03; r.totalShares=1000000;
    r.company="Nova Teknoloji"; r.news="Nova Teknoloji halka arzı başladı. İzahnameyi inceleyin.";
    Object.values(r.players).forEach(p=>{p.cash=100000;p.shares=0;p.portfolio={};});
  } else {
    r.prices={HISSE:100,ALTIN:100,TAHVIL:100,FON:100,NAKIT:1};
    r.news="Piyasa açıldı. İlk portföyünüzü oluşturun.";
    Object.values(r.players).forEach(p=>{p.cash=1000000;p.portfolio={HISSE:0,ALTIN:0,TAHVIL:0,FON:0,NAKIT:0};});
  }
}
io.on("connection", socket => {
  socket.on("createRoom", ({game,pin}, cb={}) => {
    if (pin!==ADMIN_PIN) return cb({ok:false,error:"Yönetici PIN'i hatalı."});
    if (!["ipo","race"].includes(game)) return cb({ok:false,error:"Geçersiz oyun."});
    const r=createRoom(game); r.adminToken=newToken(); socket.join(r.code); socket.data.room=r.code; socket.data.admin=true;
    cb({ok:true,code:r.code,admin:true,token:r.adminToken}); emitRoom(r);
  });
  socket.on("joinRoom", ({code,name}, cb={}) => {
    const r=rooms[String(code||"").toUpperCase()];
    if (!r) return cb({ok:false,error:"Oda bulunamadı. Oda kodunu kontrol edin."});
    if (Object.keys(r.players).length>=MAX_PLAYERS) return cb({ok:false,error:"Bu oda 100 oyuncu sınırına ulaştı."});
    if (r.ended) return cb({ok:false,error:"Bu oyun sona ermiş."});
    const player={id:newToken().slice(0,12),token:newToken(),socketId:socket.id,name:cleanName(name)||"Oyuncu",cash:r.game==="race"?1000000:100000,shares:0,portfolio:{HISSE:0,ALTIN:0,TAHVIL:0,FON:0,NAKIT:0},joinedAt:Date.now()};
    r.players[player.id]=player; socket.join(r.code); socket.data.room=r.code; socket.data.pid=player.id; socket.data.admin=false;
    cb({ok:true,code:r.code,game:r.game,playerId:player.id,token:player.token}); emitRoom(r);
  });
  // Kopan oyuncu veya yönetici, cihazında saklanan anahtarla aynı odaya geri döner.
  socket.on("resume", ({code,token,admin,pin,takeover}={}, cb=()=>{}) => {
    const r=rooms[code]; if(!r||!token) return cb({ok:false});
    if(admin) {
      if(token!==r.adminToken||pin!==ADMIN_PIN) return cb({ok:false});
      socket.data.admin=true; socket.data.pid=null;
    } else {
      const p=Object.values(r.players).find(x=>x.token===token); if(!p) return cb({ok:false});
      if(!takeover && io.sockets.sockets.get(p.socketId)?.connected) return cb({ok:false,busy:true});
      p.socketId=socket.id; socket.data.admin=false; socket.data.pid=p.id;
    }
    socket.join(r.code); socket.data.room=r.code;
    cb({ok:true,code:r.code,game:r.game,playerId:socket.data.pid}); socket.emit("state",publicRoom(r));
  });
  socket.on("startGame", ({pin}, cb=()=>{}) => {
    const r=rooms[socket.data.room]; if(!r||!socket.data.admin||pin!==ADMIN_PIN) return cb({ok:false,error:"Yetki yok."});
    initGame(r); r.started=true; r.ended=false; r.round=1; addHistory(r,"Oyun başladı."); emitRoom(r); cb({ok:true});
  });
  socket.on("marketNews", ({pin,text,changes,demand}, cb=()=>{}) => {
    const r=rooms[socket.data.room]; if(!r||!socket.data.admin||pin!==ADMIN_PIN) return cb({ok:false,error:"Yetki yok."});
    if(!r.started||r.ended) return cb({ok:false,error:"Oyun aktif değil."});
    if(r.game==="race") { publishRace(r,text,changes,demand); emitRoom(r); return cb({ok:true}); }
    r.round++; r.news=String(text||"Piyasa güncellendi.").slice(0,240);
    if(r.game==="ipo" && Number.isFinite(Number(changes?.IPO))) r.sharePrice=Math.max(1,Math.round(r.sharePrice*(1+Number(changes.IPO)/100)*100)/100);
    addHistory(r,r.news); emitRoom(r); cb({ok:true});
  });
  socket.on("trade", ({asset,amount,action}, cb=()=>{}) => {
    const r=rooms[socket.data.room], p=r?.players[socket.data.pid];
    if(p && p.socketId!==socket.id) return cb({ok:false,error:"Bu oyuncu başka bir sekmede açık."});
    if(!r||!p||!r.started||r.ended) return cb({ok:false,error:"İşlem yapılamıyor."});
    amount=Math.floor(Number(amount)); if(!Number.isFinite(amount)||amount<=0||amount>100000000) return cb({ok:false,error:"Geçersiz miktar."});
    if(r.game==="ipo") {
      if(asset!=="IPO"||!["buy","sell"].includes(action)) return cb({ok:false,error:"Geçersiz işlem."});
      const cost=amount*r.sharePrice;
      if(action==="buy") { if(cost>p.cash) return cb({ok:false,error:"Yetersiz nakit."}); p.cash-=cost; p.shares+=amount; }
      else { if(amount>p.shares) return cb({ok:false,error:"Yeterli hisseniz yok."}); p.shares-=amount; p.cash+=cost; }
    } else {
      if(!Object.hasOwn(r.prices,asset)||!["buy","sell"].includes(action)) return cb({ok:false,error:"Geçersiz varlık."});
      const price=r.prices[asset], cost=amount*price, units=p.portfolio[asset]||0, had=p.cash;
      if(action==="buy") { if(cost>p.cash) return cb({ok:false,error:"Yetersiz nakit."}); p.cash-=cost; p.portfolio[asset]=units+amount; }
      else { if(amount>units) return cb({ok:false,error:"Yeterli varlığınız yok."}); p.portfolio[asset]=units-amount; p.cash+=cost; }
      r.flow=r.flow||{}; r.flow[asset]=(r.flow[asset]||0)+(had-p.cash);
    }
    emitRoom(r); cb({ok:true});
  });
  // Gizli senaryo planı yalnızca yönetici ekranına gönderilir; oyunculara giden "state" içinde yoktur.
  const adminRoom = pin => { const r=rooms[socket.data.room]; return r&&r.game==="race"&&socket.data.admin&&pin===ADMIN_PIN?r:null; };
  socket.on("planGet", ({pin}={}, cb=()=>{}) => { const r=adminRoom(pin); cb(r?{ok:true,plan:r.plan||[]}:{ok:false,error:"Yetki yok."}); });
  socket.on("planAdd", ({pin,text,changes}={}, cb=()=>{}) => {
    const r=adminRoom(pin); if(!r) return cb({ok:false,error:"Yetki yok."});
    r.plan=r.plan||[]; if(r.plan.length>=20) return cb({ok:false,error:"En fazla 20 senaryo planlanabilir."});
    r.plan.push({id:newToken().slice(0,8),text:String(text||"Piyasa güncellendi.").slice(0,240),changes:cleanChanges(changes)});
    cb({ok:true,plan:r.plan});
  });
  socket.on("planRemove", ({pin,id}={}, cb=()=>{}) => {
    const r=adminRoom(pin); if(!r) return cb({ok:false,error:"Yetki yok."});
    r.plan=(r.plan||[]).filter(x=>x.id!==id); cb({ok:true,plan:r.plan});
  });
  socket.on("planPublish", ({pin,id,demand}={}, cb=()=>{}) => {
    const r=adminRoom(pin); if(!r) return cb({ok:false,error:"Yetki yok."});
    if(!r.started||r.ended) return cb({ok:false,error:"Oyun aktif değil."});
    const item=(r.plan||[]).find(x=>x.id===id); if(!item) return cb({ok:false,error:"Bu senaryo planda yok."});
    r.plan=r.plan.filter(x=>x!==item); publishRace(r,item.text,item.changes,demand); emitRoom(r); cb({ok:true,plan:r.plan});
  });
  socket.on("endGame", ({pin}, cb=()=>{}) => {
    const r=rooms[socket.data.room]; if(!r||!socket.data.admin||pin!==ADMIN_PIN) return cb({ok:false,error:"Yetki yok."});
    r.ended=true; addHistory(r,"Oyun sona erdi."); emitRoom(r); cb({ok:true});
  });
});
function lanUrls() {
  const out=[]; for(const list of Object.values(os.networkInterfaces())) for(const x of list||[]) if(x.family==="IPv4"&&!x.internal) out.push(`http://${x.address}:${PORT}`);
  return out;
}
server.listen(PORT,"0.0.0.0",()=>{console.log(`Finans oyunları hazır: http://localhost:${PORT}`);lanUrls().forEach(x=>console.log(`Aynı Wi-Fi'deki telefonlar: ${x}`));console.log(`Yönetici PIN: ${ADMIN_PIN}`);});
