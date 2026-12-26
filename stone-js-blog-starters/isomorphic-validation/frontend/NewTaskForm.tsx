import { JSX, FormEvent, useState } from 'react'
import { useService } from '@stone-js/use-react'
import { Validator } from '@stone-js/validation'
import { NewTask, Task } from '../app/schemas'

export interface NewTaskFormProps {
  /** Called with the task the API created. */
  onCreated?: (task: Task) => void
}

/**
 * NewTaskForm
 *
 * The form checks its values with the same `NewTask` the route uses, through the `validator` service
 * that `@Validation()` registers. A value this form accepts is a value the API accepts, because one
 * object decides both. The check is a convenience for the user: the route is still the guard.
 *
 * It imports the schema, not the controller, so no backend code travels to the browser with it.
 */
export function NewTaskForm ({ onCreated }: NewTaskFormProps): JSX.Element {
  const validator = useService<Validator>('validator')
  const [errors, setErrors] = useState<Record<string, string>>({})

  /** Validate, then send. Resolves `true` when the API created the task. */
  const submit = async (values: unknown): Promise<boolean> => {
    const result = validator.validate(NewTask, values) // never throws: inspect `result.success`

    if (!result.success) {
      // On the form an issue's path is the field name (`title`); the API prefixes it with its source (`body.title`).
      setErrors(Object.fromEntries(result.issues.map(({ path, message }) => [path.join('.'), message])))
      return false
    }

    setErrors({})

    try {
      const response = await fetch('/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(result.value)
      })

      if (!response.ok) {
        setErrors({ form: 'The server refused the task.' })
        return false
      }

      onCreated?.(await response.json() as Task)
      return true
    } catch {
      setErrors({ form: 'The server could not be reached.' })
      return false
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const form = event.currentTarget
    void submit(Object.fromEntries(new FormData(form))).then((created) => { if (created) form.reset() })
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <label htmlFor='title'>New task</label>
      <input id='title' name='title' aria-invalid={errors.title !== undefined} />
      {errors.title !== undefined && <p role='alert'>{errors.title}</p>}
      {errors.form !== undefined && <p role='alert'>{errors.form}</p>}
      <button type='submit'>Add task</button>
    </form>
  )
}
