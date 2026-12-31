---
"@stone-js/cloud-file": patch
"@stone-js/cache": patch
"@stone-js/queue": patch
"@stone-js/realtime": patch
"@stone-js/rate-limit": patch
"@stone-js/mcp-dev": patch
---

refactor(cloud-file,cache,queue,realtime,rate-limit): one key, one vocabulary, and a driver declared by factory

The module is `@stone-js/cloud-file`, its decorator is `@CloudFile` and its blueprint is `cloudFileBlueprint`, but its key was `stone.filesystem` and its services were `storage` and `fileSystem`. The key and the services now carry the name of the module, so the key an application writes is the one the documentation looks up. The knowledge that `@stone-js/mcp-dev` serves to an agent says the same.

A store that no built-in driver covers could only be added by registering it on a manager from a provider, which does not hold: the container is built again for every event, so what a provider registers during one event is gone for the next. A store is now declared where the others are, in the configuration, with a `factory` that is called on first use with the configuration of the entry and the container it is built in. The same `factory` works on a cloud-file disk, a cache store, a queue connection and a realtime connection, and `driver` becomes optional on each (`local` for a disk, `memory` for the other three). An entry with neither a known `driver` nor a `factory` is refused when the module registers. The `register` and `registerFactory` methods of the managers are unchanged.

The rate limit manager is also bound as `rateLimitManager`, the name every other manager has.

### Breaking

- Before: `blueprint.set('stone.filesystem', { disks: [...] })`. After: `blueprint.set('stone.cloudFile', { disks: [...] })`. The old key is not read.
- Before: `constructor ({ fileSystem })` for the default disk and `constructor ({ storage })` for the manager. After: `constructor ({ cloudFile })` and `constructor ({ cloudFileManager })`; `fileSystem` and `storage` are no longer bound.
- Before: the type `FilesystemConfig`. After: `CloudFileModuleConfig`.
