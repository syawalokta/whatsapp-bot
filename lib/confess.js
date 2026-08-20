import fs from 'fs'
import path from 'path'
import crypto from 'crypto';

const FILE = './tmp/confess.json'

if (!fs.existsSync('./tmp')) {
  fs.mkdirSync('./tmp', { recursive: true })
}

if (!fs.existsSync(FILE)) {
  fs.writeFileSync(FILE, JSON.stringify({}))
}

export function loadSessions() {
  try {
    return JSON.parse(fs.readFileSync(FILE))
  } catch {
    return {}
  }
}

export function saveSessions(data) {
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2))
}

export function createSession(sender, target, from) {
  const sessions = loadSessions()

  const id = crypto.randomUUID()

  sessions[id] = {
    id,
    sender,
    target,
    from,
    createdAt: Date.now(),
    expiresAt: Date.now() + 86400000
  }

  saveSessions(sessions)

  return sessions[id]
}

export function getSession(jid) {
  const sessions = loadSessions()

  return Object.values(sessions).find(
    v => v.sender === jid || v.target === jid
  )
}

export function refreshSession(id) {
  const sessions = loadSessions()

  if (!sessions[id]) return

  sessions[id].expiresAt = Date.now() + 86400000

  saveSessions(sessions)
}

export function deleteSession(id) {
  const sessions = loadSessions()

  delete sessions[id]

  saveSessions(sessions)
}

export function cleanExpired() {
  const sessions = loadSessions()

  const now = Date.now()

  const removed = []

  for (const id of Object.keys(sessions)) {
    if (now > sessions[id].expiresAt) {
      removed.push(sessions[id])
      delete sessions[id]
    }
  }

  saveSessions(sessions)

  return removed
}