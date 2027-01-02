import { BlankTitleError, createTask, idFromTitle, taskStatus } from '../app/domain/task'

/**
 * The domain, alone.
 *
 * Plain strings in, plain objects out: no kernel, no adapter, no event, nothing to boot. This is the
 * only place the rules of a task are tested. The runtimes are tested for what they add (see
 * tests/contexts.spec.ts), and they all answer what these functions compute.
 */
describe('the task domain', () => {
  describe('idFromTitle', () => {
    it.each([
      ['Write the docs', 'write-the-docs'],
      ['  Write the docs  ', 'write-the-docs'],
      ['Write   the    docs', 'write-the-docs'],
      ['Write\tthe\ndocs', 'write-the-docs'],
      ['SHIP', 'ship'],
      ['ship it: now', 'ship-it:-now']
    ])('turns %j into %j', (title, id) => {
      expect(idFromTitle(title)).toBe(id)
    })
  })

  describe('createTask', () => {
    it('makes a task that is not done, named by its title', () => {
      expect(createTask('Write the docs')).toEqual({ id: 'write-the-docs', title: 'Write the docs', done: false })
    })

    it('keeps the title as written, without the blanks around it', () => {
      expect(createTask('  Write   the docs ')).toEqual({ id: 'write-the-docs', title: 'Write   the docs', done: false })
    })

    it.each(['', ' ', '   ', '\t\n'])('refuses the title %j, which names nothing', (title) => {
      expect(() => createTask(title)).toThrow(BlankTitleError)
      expect(() => createTask(title)).toThrow('A task needs a title.')
    })
  })

  describe('taskStatus', () => {
    it('says a task is open until a store says otherwise', () => {
      expect(taskStatus('42')).toEqual({ id: '42', done: false })
    })
  })
})
