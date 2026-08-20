import crypto from 'crypto'
import {
  createSession,
  getSession
} from '../lib/confess.js'

let handler = async (m, { conn, text }) => {
  if (!text) {
    throw `
contoh:

.confess 628xxxx|okto|halo semangat ya
`.trim()
  }

  let [target, from, ...msg] = text.split('|')

  if (!target || !from || !msg.length) {
    throw `
format salah

.confess 628xxxx|okto|halo semangat ya
`.trim()
  }

  target = target.replace(/[^0-9]/g, '')

  let jid = target + '@s.whatsapp.net'

  if (jid === m.sender) {
    return m.reply('lu mau confess ke diri sendiri? 😭')
  }

  let check = await conn.onWhatsApp(jid)

  if (!check?.[0]?.exists) {
    return m.reply('nomor target tidak terdaftar di whatsapp.')
  }

  let active = getSession(m.sender)

  if (active) {
    return m.reply(
      'masih ada sesi confess aktif.\nketik *.cend* dulu.'
    )
  }

  let targetName = await conn.getName(jid)

  let session = createSession(
    m.sender,
    jid,
    from.trim()
  )

  let message = `*💌 confess message*

from: ${from.trim()}
to: ${targetName}

message:
${msg.join('|').trim()}

balasan menggunakan .creply pesan

anon message service`

  await conn.sendMessage(jid, {
    text: message
  })

  m.reply('✅ pesan berhasil dikirim.')
}

handler.help = ['confess']
handler.tags = ['fun']
handler.command = /^confess$/i

export default handler