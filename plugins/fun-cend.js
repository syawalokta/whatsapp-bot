import {
  getSession,
  deleteSession
} from '../lib/confess.js'

let handler = async (m, { conn }) => {
  let session = getSession(m.sender)

  if (!session) {
    return m.reply('tidak ada sesi confess aktif.')
  }

  let partner =
    session.sender === m.sender
      ? session.target
      : session.sender

  deleteSession(session.id)

  await conn.sendMessage(partner, {
    text: '❌ sesi confess telah diakhiri.'
  })

  m.reply('❌ sesi confess berhasil diakhiri.')
}

handler.help = ['cend']
handler.tags = ['fun']
handler.command = /^cend$/i

export default handler