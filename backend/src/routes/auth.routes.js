import { Router } from 'express';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

import pool from '../config/db.config.js';
import {
    clearSessionCookie,
    createSession,
    deleteSession,
    getSessionId,
    requireAuth,
    setSessionCookie
} from '../middleware/auth.middleware.js';

const router = Router();
const scryptAsync = promisify(crypto.scrypt);

const DEMO_USERS = [
    {
        name: 'Diego Baez (Alumno DICIS)',
        email: 'd.baez@ugto.mx',
        password: '123456',
        role: 'ciudadano'
    },
    {
        name: 'Laura Mendoza (Alumno DICIVA)',
        email: 'l.mendoza@ugto.mx',
        password: '123456',
        role: 'ciudadano'
    },
    {
        name: 'Administrador CiudApp',
        email: 'admin@ciudapp.local',
        password: '123456',
        role: 'autorizado'
    }
];

const roleIdFor = (role) => role === 'autorizado' ? 2 : 1;

const hashPassword = async (password) => {
    const salt = crypto.randomBytes(16).toString('hex');
    const derivedKey = await scryptAsync(password, salt, 64);
    return `scrypt:${salt}:${Buffer.from(derivedKey).toString('hex')}`;
};

const verifyPassword = async (password, storedHash) => {
    const [algorithm, salt, hash] = String(storedHash).split(':');

    if (algorithm !== 'scrypt' || !salt || !hash) return false;

    const derivedKey = await scryptAsync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    const actual = Buffer.from(derivedKey);

    return expected.length === actual.length
        && crypto.timingSafeEqual(expected, actual);
};

const publicUser = (user) => ({
    id: user.id_usuario,
    name: user.nombre,
    email: user.correo,
    role: user.id_rol === 2 ? 'autorizado' : 'ciudadano'
});

export const ensureDemoUsers = async () => {
    for (const demoUser of DEMO_USERS) {
        const [existing] = await pool.execute(
            'SELECT id_usuario FROM usuarios WHERE correo = ?',
            [demoUser.email]
        );

        if (existing.length > 0) continue;

        await pool.execute(
            `INSERT INTO usuarios
                (id_rol, nombre, correo, contrasena_hash)
             VALUES (?, ?, ?, ?)`,
            [
                roleIdFor(demoUser.role),
                demoUser.name,
                demoUser.email,
                await hashPassword(demoUser.password)
            ]
        );
    }
};

router.post('/register', async (req, res, next) => {
    try {
        const name = String(req.body.name || '').trim();
        const email = String(req.body.email || '').trim().toLowerCase();
        const password = String(req.body.password || '');
        const role = 'ciudadano';

        if (!name || name.length > 150 || !/^\S+@\S+\.\S+$/.test(email)
            || password.length < 6 || password.length > 128) {
            return res.status(400).json({
                success: false,
                message: 'Nombre, correo y una contraseña de al menos 6 caracteres son obligatorios.'
            });
        }

        const [existing] = await pool.execute(
            'SELECT id_usuario FROM usuarios WHERE correo = ?',
            [email]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'Este correo ya se encuentra registrado.'
            });
        }

        const [result] = await pool.execute(
            `INSERT INTO usuarios
                (id_rol, nombre, correo, contrasena_hash)
             VALUES (?, ?, ?, ?)`,
            [roleIdFor(role), name, email, await hashPassword(password)]
        );

        const [created] = await pool.execute(
            'SELECT id_usuario, id_rol, nombre, correo FROM usuarios WHERE id_usuario = ?',
            [result.insertId]
        );

        return res.status(201).json({
            success: true,
            user: publicUser(created[0])
        });
    } catch (error) {
        next(error);
    }
});

router.post('/login', async (req, res, next) => {
    try {
        const email = String(req.body.email || '').trim().toLowerCase();
        const password = String(req.body.password || '');

        if (!/^\S+@\S+\.\S+$/.test(email) || password.length > 128) {
            return res.status(401).json({
                success: false,
                message: 'Credenciales incorrectas. Verifica tu correo y contraseña.'
            });
        }

        const [users] = await pool.execute(
            `SELECT id_usuario, id_rol, nombre, correo, contrasena_hash
             FROM usuarios
             WHERE correo = ? AND activo = TRUE`,
            [email]
        );

        if (users.length === 0 || !(await verifyPassword(password, users[0].contrasena_hash))) {
            return res.status(401).json({
                success: false,
                message: 'Credenciales incorrectas. Verifica tu correo y contraseña.'
            });
        }

        const sessionId = await createSession(users[0].id_usuario);
        setSessionCookie(res, sessionId);

        return res.json({
            success: true,
            user: publicUser(users[0])
        });
    } catch (error) {
        next(error);
    }
});

router.get('/me', requireAuth, (req, res) => {
    res.json({
        success: true,
        user: req.user
    });
});

router.post('/logout', requireAuth, async (req, res, next) => {
    try {
        await deleteSession(req.sessionId);
        clearSessionCookie(res);
        return res.json({ success: true });
    } catch (error) {
        next(error);
    }
});

export default router;
