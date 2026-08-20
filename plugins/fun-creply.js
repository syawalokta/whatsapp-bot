import {
  getSession,
  refreshSession
} from '../lib/confess.js'

let handler = async (m, { conn, text }) => {
  if (!text) {
    return m.reply('masukkan pesan.')
  }

  let session = getSession(m.sender)

  if (!session) {
    return m.reply('tidak ada sesi confess aktif.')
  }

  let partner =
    session.sender === m.sender
      ? session.target
      : session.sender

  await conn.sendMessage(partner, {
    text: `*💌 confess reply*

${text}

anon message service`
  })

  refreshSession(session.id)

  m.reply('✅ balasan berhasil dikirim.')
}

handler.help = ['creply']
handler.tags = ['fun']
handler.command = /^creply$/i

export default handler