// /api/users - Mitspieler verwalten (nur Besitzer): Blatt "Nutzer".
//   GET   alle Mitspieler mit Zugangscode
//   POST  action "add" { name }     Person anlegen, Code wird erzeugt
//         action "reset" { name }   neuen Code erzeugen, der alte gilt nicht mehr
//         action "remove" { name }  Person entfernen (Lernstand und Punkte bleiben)
// Die Antwort ist immer die neue Liste; bei add/reset steht die Person in "changed".
import { HttpError, body, endpoint, ownerOnly } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { ensureSchema } from './_lib/schema.js'
import { addUser, listUsers, removeUser, resetCode } from './_lib/users.js'

export default endpoint({
  async GET(req) {
    ownerOnly(req)
    const store = getStore()
    await ensureSchema(store)
    return { users: await listUsers(store) }
  },

  async POST(req) {
    ownerOnly(req)
    const b = body(req)
    const store = getStore()
    let changed = null
    switch (b.action) {
      case 'add':
        changed = await addUser(store, b.name)
        break
      case 'reset':
        changed = await resetCode(store, b.name)
        break
      case 'remove':
        await removeUser(store, b.name)
        break
      default:
        throw new HttpError(400, 'bad_request', 'Unbekannte action.')
    }
    return { users: await listUsers(store), changed }
  },
})
