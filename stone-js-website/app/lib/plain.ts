/** The text of a catalog string without its inline markup and entities: what a screen reader label or a heading id is made of. */
export function plain (rich: string): string {
  return rich.replace(/<[^>]*>/g, '').replace(/&(lt|gt|amp);/g, (_, name: string) => (name === 'lt' ? '<' : name === 'gt' ? '>' : '&'))
}
