/** The text of a catalog string without its inline markup and entities: what a screen reader label or a heading id is made of. */
export function plain (rich: string): string {
  // One pass can leave a tag behind: removing `<b>` from `<<b>script>` joins what was around it into a new tag. Strip until stable.
  let text = rich
  for (let before = ''; before !== text;) {
    before = text
    text = text.replace(/<[^>]*>/g, '')
  }
  return text.replace(/&(lt|gt|amp);/g, (_, name: string) => (name === 'lt' ? '<' : name === 'gt' ? '>' : '&'))
}
