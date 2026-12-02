const crudRouter = require('./crudFactory');
module.exports = crudRouter('suppliers', ['name', 'phone', 'email', 'address']);
