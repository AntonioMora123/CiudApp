import mysql from 'mysql2/promise';

const pool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'ciudapp',
    allowPublicKeyRetrieval: true,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: 'utf8mb4'
});

export const testConnection = async () => {
    const connection = await pool.getConnection();

    try {
        await connection.ping();
        console.log('Conexión con MySQL establecida');
    } finally {
        connection.release();
    }
};

export default pool;
