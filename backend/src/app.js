import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import indexRoutes from './routes/index.routes.js';

const app = express();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.disable('x-powered-by');

app.use(cors({
    origin: true,
    credentials: true
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.use('/api', indexRoutes);

app.use(express.static(
    path.join(__dirname, '../../frontend')
));

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: 'Ruta no encontrada'
    });
});

app.use((error, req, res, next) => {
    console.error(error);

    const status = error.status || 500;

    res.status(status).json({
        success: false,
        message: status === 400
            ? 'Solicitud incorrecta'
            : status === 413
                ? 'Solicitud demasiado grande'
                : 'Error interno del servidor'
    });
});

export default app;
