const crudRouter = require('./crudFactory');
module.exports = crudRouter('categories', ['name', 'description']);
