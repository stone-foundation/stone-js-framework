---
'@stone-js/cli': patch
---

**A scaffold no longer shares its working folder with another one (`@stone-js/cli`).** `npm create @stone-js` fetched the starter package into a folder named after the link, in the temporary directory every process on the machine shares. Two scaffolds started together installed into the same folder and one of them failed with `ENOTEMPTY`; on a machine other people log in to, someone else could create that folder first and have the next scaffold read a starter they chose. Each fetch now has a folder of its own, with a random name and a mode only its owner can use, and it is removed when the scaffold ends.
