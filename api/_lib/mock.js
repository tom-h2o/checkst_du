// Sheet-Ersatz im Arbeitsspeicher fuer lokale Entwicklung und Tests
// (MOCK_SHEET=1). Verhaelt sich wie der Google-Store in store.js.

/** Test-Sheet; startet leer wie ein frisch angelegtes Sheet (die App fuellt die Startliste). */
export function mockState() {
  return (globalThis.__checkstduMock ??= { tabs: [{ id: 0, title: 'Tabelle1', rows: [] }, ...mockUsers()] })
}

/** Lokale Mitspieler zum Ausprobieren: MOCK_USERS="Tom:APP-PASSWORT,Anna:anna-code". */
function mockUsers() {
  const list = String(process.env.MOCK_USERS ?? '').split(',').map((entry) => entry.split(':').map((part) => part.trim())).filter((e) => e[0] && e[1])
  return list.length ? [{ id: 1, title: 'Nutzer', rows: [['Name', 'Zugangscode'], ...list] }] : []
}

const colIndex = (letters) => letters.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

/** Parst Bereiche wie "A2:I", "A1:B1" oder "A2:A". */
function parseRange(range) {
  const m = /^([A-Z]+)(\d+)?:([A-Z]+)(\d+)?$/.exec(range)
  if (!m) throw new Error(`Bereich nicht unterstuetzt: ${range}`)
  return {
    c0: colIndex(m[1]),
    r0: m[2] ? Number(m[2]) - 1 : 0,
    c1: colIndex(m[3]),
    r1: m[4] ? Number(m[4]) - 1 : Infinity,
  }
}

export function createMockStore(state = mockState()) {
  const find = (title) => {
    const tab = state.tabs.find((t) => t.title === title)
    if (!tab) throw new Error(`Blatt nicht gefunden: ${title}`)
    return tab
  }

  return {
    state,
    async tabs() {
      return state.tabs.map((t) => ({ id: t.id, title: t.title }))
    },
    async read(ranges) {
      return ranges.map(({ tab, range }) => {
        const { c0, r0, c1, r1 } = parseRange(range)
        const rows = find(tab).rows.slice(r0, r1 === Infinity ? undefined : r1 + 1).map((row) => row.slice(c0, c1 + 1))
        // Wie Google Sheets: leere Zeilen am Ende kommen nicht mit.
        while (rows.length && !rows.at(-1).some((v) => v !== '' && v != null)) rows.pop()
        return rows
      })
    },
    async write(updates) {
      for (const { tab, row, values } of updates) {
        const rows = find(tab).rows
        values.forEach((v, i) => {
          const target = (rows[row - 1 + i] ??= [])
          v.forEach((cell, c) => (target[c] = cell))
        })
        for (let i = 0; i < rows.length; i++) rows[i] ??= []
      }
    },
    async append(tab, newRows) {
      find(tab).rows.push(...newRows.map((r) => [...r]))
    },
    async clear(ranges) {
      for (const { tab, range } of ranges) {
        const { c0, r0, c1, r1 } = parseRange(range)
        find(tab).rows.forEach((row, r) => {
          if (r < r0 || r > r1) return
          for (let c = c0; c <= Math.min(c1, row.length - 1); c++) row[c] = ''
        })
      }
    },
    async deleteTabs(ids) {
      state.tabs = state.tabs.filter((t) => !ids.includes(t.id))
    },
    async addTabs(titles) {
      let next = Math.max(-1, ...state.tabs.map((t) => t.id)) + 1
      for (const title of titles) state.tabs.push({ id: next++, title, rows: [] })
    },
    async renameTab(id, title) {
      state.tabs.find((t) => t.id === id).title = title
    },
  }
}
