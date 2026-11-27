// GET /api/data - liefert alles, was die App braucht: Woerter, Lernstand und
// Tagesverlauf des angemeldeten Nutzers, dazu die Mitspieler.
import { endpoint } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { TABS, USER_COLUMN, dataRange, ensureSchema, ownsRow } from './_lib/schema.js'
import { publicUser, readUsers } from './_lib/users.js'
import { dayFromRow, dedupeProgress, progressFromRow, slangFromRow } from './_lib/rows.js'

export default endpoint({
  async GET(req) {
    const store = getStore()
    const changed = await ensureSchema(store)
    const keys = ['woerter', 'lernstand', 'verlauf']
    const [woerter, lernstand, verlauf] = await store.read(keys.map((key) => ({ tab: TABS[key].title, range: dataRange(TABS[key]) })))
    // Lernstand und Verlauf teilen sich alle; hier zaehlen nur die Zeilen des angemeldeten Nutzers.
    const mine = (rows, key) => rows.filter((r) => ownsRow(r, USER_COLUMN[key], req.user))
    return {
      vocab: woerter.map(slangFromRow).filter((v) => v.id && v.term),
      progress: dedupeProgress(mine(lernstand, 'lernstand').map(progressFromRow)),
      days: mine(verlauf, 'verlauf').map(dayFromRow).filter((d) => d.date),
      claude: Boolean(process.env.ANTHROPIC_API_KEY),
      schemaChanges: changed,
      me: req.user,
      // Mitspieler fuer das Meeting-Spiel
      players: (await readUsers(store)).map((u) => publicUser(u).name),
    }
  },
})
