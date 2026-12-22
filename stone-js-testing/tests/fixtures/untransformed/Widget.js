// What an application's source looks like: a decorated class. Node cannot read it, which is the point:
// this file is only ever imported by a process that has no transform, never by the test runner.
const sealed = (target) => target

@sealed
export class Widget {}
