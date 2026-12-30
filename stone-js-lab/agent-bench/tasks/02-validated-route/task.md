This is a Stone.js service that lists tasks. Its packages, including the validation module and zod, are installed.
Add `POST /tasks`, which creates a task through the existing `taskService.create()` and answers 201 with the task it returns.
The body is `{ "title": string of 1 to 80 characters, "priority": integer from 1 to 5, optional, 3 when missing }`.
`taskService.create()` receives `{ title, priority }`, with the default applied.
A body that breaks these rules is refused with status 422 and a JSON body, and `taskService.create()` is not called.
Make sure `npm test` passes when you are done.
