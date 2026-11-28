// Store Manager 1.1.6 — team (Step 0 split from index.html; no behavior change).
// Team: read-only member list.
globalThis.App = globalThis.App || {};

// ── TEAM (1.1.5): read-only list of everyone registered with access ──
// Source: the admins collection (doc id = Auth uid; fields email, phone,
// role, createdAt, plus name once the account panel writes it). The name
// shows '—' until a member sets one in their account panel. The list
// rule is isAdmin()-only, so a manager login sees the admin-only note.
function rTeam(){
  const tb=$('teamList'); if(!tb) return;
  if(teamDenied){
    tb.innerHTML='<tr><td colspan="5">'+es(icOrDot('lock'),'عرض الفريق متاح لحساب الأدمن فقط')+'</td></tr>';
    return;
  }
  tb.innerHTML=teamMembers.length?teamMembers.map((m,i)=>{
    const nm=(m.name||'').trim();
    return '<tr><td class="ci">'+(i+1)+'</td><td style="font-weight:700">'+escHtml(nm||'—')+'</td><td dir="ltr" style="text-align:left">'+escHtml(m.email||'—')+'</td><td dir="ltr" style="text-align:left">'+escHtml(m.phone||'—')+'</td><td>'+(m.role==='admin'?'أدمن':(m.role==='manager'?'مدير':'—'))+'</td></tr>';
  }).join(''):'<tr><td colspan="5">'+es(icOrDot('users'),'مفيش أعضاء فريق لسه')+'</td></tr>';
}
let teamMembers=[], teamDenied=false;
// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.team = {
  render: rTeam,
};
