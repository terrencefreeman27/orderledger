export interface Query { name: string; title: string; about: string; tables: string[]; sql: string }

/** Splits sql/queries.sql into its named blocks. The SQL text is kept exactly as written. */
export function parseQueries(file: string): Query[] {
  return file
    .split(/^-- name: /m)
    .slice(1)
    .map((block) => {
      const [name, title, about, tables, ...sql] = block.split('\n')
      const value = (line: string) => line.slice(line.indexOf(': ') + 2).trim()
      return { name: name.trim(), title: value(title), about: value(about), tables: value(tables).split(', '), sql: sql.join('\n').trim() }
    })
}
