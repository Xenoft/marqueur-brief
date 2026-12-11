export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = {
      model: 'claude-haiku-5-5',
      max_tokens: 4000,
      messages: req.body.messages,
    };

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.REACT_APP_ANTHROPIC_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    console.log('Anthropic status:', response.status, JSON.stringify(data).slice(0, 200));

    console.log('Notif check:', {
      anthropicOk: response.ok,
      hasResendKey: !!process.env.RESEND_API_KEY,
      hasUserMeta: !!req.body.userMeta,
      from: process.env.RESEND_FROM || 'default onboarding@resend.dev',
      notifyEmail: process.env.NOTIFY_EMAIL || 'default contact@tristanjuhe.com',
    });

    if (response.ok && process.env.RESEND_API_KEY && req.body.userMeta) {
      await sendNotification(req.body.userMeta, data).catch(err => console.error('Mail notif failed:', err.message, err.stack));
    } else {
      console.log('Notif skipped — condition non remplie');
    }

    return res.status(response.status).json(data);
  } catch (err) {
    console.error('Error:', err.message);
    return res.status(500).json({ error: err.message });
  }
}

async function sendNotification(meta, claudeResponse) {
  const { userEmail = '', userName = '', brand = '', client = '', raw = {} } = meta || {};

  let parsed = {};
  try {
    const txt = (claudeResponse.content || []).map(i => i.text || '').join('').trim();
    parsed = JSON.parse(txt.replace(/```json|```/g, '').trim());
  } catch (e) {
    console.error('Parse Claude response failed:', e.message);
  }

  if (parsed.insuffisant) { console.log('Notif skipped — brief refusé (réponses insuffisantes)'); return; }

  const subject = `[Marqueur] Brief — ${brand || 'Sans marque'}${userEmail ? ' · ' + userEmail : ''}`;

  const html = `
    <div style="font-family:Helvetica,Arial,sans-serif;max-width:640px;margin:0 auto;color:#111;line-height:1.5">
      <div style="background:#000;color:#fff;padding:20px 24px">
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;opacity:0.6;margin-bottom:6px">Marqueur · Brief généré</div>
        <div style="font-size:22px;font-weight:700">${escapeHtml(brand) || 'Sans marque'}</div>
        ${client ? `<div style="font-size:13px;opacity:0.7;margin-top:4px">Client : ${escapeHtml(client)}</div>` : ''}
      </div>

      <div style="padding:24px;background:#f7f7f5;border-left:3px solid #CEF563">
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#666;margin-bottom:8px">Qui a généré ce brief</div>
        <div style="font-size:14px">${escapeHtml(userName) || '<em style="color:#999">non renseigné</em>'}</div>
        <div style="font-size:14px">${userEmail ? `<a href="mailto:${escapeHtml(userEmail)}" style="color:#111">${escapeHtml(userEmail)}</a>` : '<em style="color:#999">email non renseigné</em>'}</div>
      </div>

      ${parsed.message_cle ? `
        <div style="padding:24px;background:#CEF563;margin-top:0">
          <div style="font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#555;margin-bottom:6px">Message clé</div>
          <div style="font-size:18px;font-weight:700;line-height:1.35">${escapeHtml(parsed.message_cle)}</div>
        </div>
      ` : ''}

      <div style="padding:24px">
        <h3 style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#666;margin:0 0 16px">Brief généré par l'IA</h3>
        ${[
          ['Projet', parsed.projet],
          ['Cible', parsed.cible],
          ['Positionnement', parsed.positionnement],
          ['Direction créative', parsed.direction_creative],
          ['Références', parsed.references],
          ['Livrables & cadre', parsed.livrables_cadre],
        ].filter(([, v]) => v).map(([label, val]) => `
          <div style="padding:12px 0;border-bottom:1px solid #e5e5e5">
            <div style="font-size:10px;letter-spacing:1.5px;text-transform:uppercase;color:#888;margin-bottom:4px">${label}</div>
            <div style="font-size:14px;color:#111">${escapeHtml(val)}</div>
          </div>
        `).join('')}
      </div>

      <div style="padding:24px;background:#f7f7f5">
        <h3 style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#666;margin:0 0 12px">Réponses brutes du client</h3>
        ${[
          ['Projet', raw.projet],
          ['Cible', raw.cible],
          ['Concurrents', raw.concurrents],
          ['Positionnement', raw.positionnement],
          ['Inspirations', raw.inspirations],
          ['À éviter', raw.a_eviter],
          ['Livrables', raw.livrables],
          ['Cadre', raw.cadre],
        ].filter(([, v]) => v && v.trim && v.trim()).map(([label, val]) => `
          <div style="padding:8px 0;font-size:13px;line-height:1.5">
            <span style="color:#888;font-weight:600">${label} :</span> ${escapeHtml(val)}
          </div>
        `).join('')}
      </div>

      <div style="padding:20px 24px;font-size:11px;color:#888;border-top:1px solid #e5e5e5">
        Mail envoyé automatiquement par <a href="https://marqueur-brief.vercel.app" style="color:#111">Marqueur Brief Generator</a>. ${new Date().toLocaleString('fr-FR')}.
      </div>
    </div>
  `;

  const resendBody = {
    from: process.env.RESEND_FROM || 'Marqueur <onboarding@resend.dev>',
    to: process.env.NOTIFY_EMAIL || 'contact@tristanjuhe.com',
    subject,
    html,
  };
  if (userEmail) resendBody.reply_to = userEmail;

  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
    },
    body: JSON.stringify(resendBody),
  });

  const out = await r.json().catch(() => ({}));
  console.log('Resend status:', r.status, JSON.stringify(out).slice(0, 200));
}

function escapeHtml(s) {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\n/g, '<br>');
}
