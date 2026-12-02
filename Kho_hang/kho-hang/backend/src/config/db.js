const mysql = require('mysql2/promise');

// Pool kết nối MySQL dùng chung cho toàn bộ ứng dụng
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'inventory_db',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,     // trả DATETIME dạng chuỗi 'YYYY-MM-DD HH:mm:ss'
  decimalNumbers: true,  // trả DECIMAL dạng number thay vì string
});

module.exports = pool;
