
import 'dotenv/config';

import app from './app.js';
import pool, {
    testConnection
} from './config/db.config.js';
import { ensureDemoUsers } from './routes/auth.routes.js';

const PORT = Number(process.env.PORT) || 3000;

// Funcion para iniciar el servidor
const startServer = async () => {
    try {
        // Verificar la base de datos
        await testConnection();
        if (process.env.NODE_ENV !== 'production') {
            await ensureDemoUsers();
        }

        // Iniciar Express
        const server = app.listen(
            PORT,
            '127.0.0.1',
            () => {
                console.log('================================');
                console.log('Servidor CiudApp iniciado');
                console.log(`Web: http://localhost:${PORT}`);
                console.log(`API: http://localhost:${PORT}/api`);
                console.log('================================');
            }
        );

        server.on('error', async (error) => {
            console.error(
                'Error del servidor:',
                error.message
            );

            await pool.end();
            process.exit(1);
        });

    } catch (error) {
        console.error(
            'No se pudo iniciar el servidor:',
            error.message
        );

        await pool.end();
        process.exit(1);
    }
};

startServer();
