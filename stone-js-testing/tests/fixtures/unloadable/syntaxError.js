// An application file whose load fails with a SyntaxError, as Node's own import does when it cannot
// parse a file. Only ever imported by the discovery tests.
throw new SyntaxError('Invalid or unexpected token')
