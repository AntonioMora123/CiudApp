import { Router } from 'express';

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

export default router;
