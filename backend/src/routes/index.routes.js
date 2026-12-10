import { Router } from 'express';

import authRoutes from './auth.routes.js';
import reportsRoutes from './reports.routes.js';

const router = Router();

router.get('/', (req, res) => {
    res.json({
        success: true,
        message: 'CiudApp API funcionando',
        health: '/api/health'
    });
});

router.get('/health', (req, res) => {
    res.json({
        success: true,
        message: 'CiudApp API funcionando'
    });
});

router.use('/auth', authRoutes);
router.use('/reports', reportsRoutes);

export default router;
