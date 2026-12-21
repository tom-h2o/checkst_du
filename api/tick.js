// Zeitgeber der App: Vercel Schedules ruft diese Funktion alle 15 Minuten auf
// (vercel.json, Zeitplan "takt"). Sie hat keine oeffentliche Adresse und braucht
// deshalb kein Geheimnis. Was zu tun ist, steht in runJobs (api/cron.js).
import { handleSchedule } from '@vercel/schedules'
import { getStore } from './_lib/store.js'
import { runJobs } from './cron.js'

export const POST = handleSchedule(async ({ scheduledAt }) => {
  // Aussprache-Dateien reichen einmal in der Stunde (spart Abfragen des Blob-Speichers).
  const result = await runJobs(getStore(), { audio: scheduledAt.getUTCMinutes() < 15 })
  console.log('takt', JSON.stringify(result))
})
