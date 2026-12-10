import { Router } from 'express';

import pool from '../config/db.config.js';

const router = Router();

const categoryMap = {
    'Infraestructura y Edificios': 'Infraestructura',
    'Servicios Básicos (Agua / Luz)': 'Servicios',
    'Conectividad y Laboratorios': 'Conectividad',
    'Áreas Verdes y Limpieza': 'Limpieza',
    'Seguridad y Accesibilidad': 'Seguridad',
    'Mobiliario y Equipamiento': 'Otros'
};

const getCatalogId = async (connection, table, name, fallbackName) => {
    const [rows] = await connection.execute(
        `SELECT * FROM ${table} WHERE nombre = ? LIMIT 1`,
        [name]
    );

    if (rows.length > 0) return rows[0][table === 'categorias' ? 'id_categoria' : 'id_sede'];

    const [fallback] = await connection.execute(
        `SELECT * FROM ${table} WHERE nombre = ? LIMIT 1`,
        [fallbackName]
    );

    return fallback.length > 0
        ? fallback[0][table === 'categorias' ? 'id_categoria' : 'id_sede']
        : null;
};

const getStatusId = async (connection, name) => {
    const [rows] = await connection.execute(
        'SELECT id_estado FROM estados WHERE nombre = ? LIMIT 1',
        [name]
    );

    return rows[0]?.id_estado || null;
};

const mapReport = (row, history) => ({
    id: row.folio,
    authorId: row.id_usuario,
    authorName: row.nombre_usuario,
    title: row.titulo,
    category: row.nombre_categoria,
    zone: row.ubicacion,
    locationRef: '',
    coords: {
        x: row.latitud === null ? 48 : Number(row.latitud),
        y: row.longitud === null ? 45 : Number(row.longitud)
    },
    status: row.nombre_estado,
    createdAt: row.fecha_creacion,
    evidenceDataUrl: '',
    history: history.map((item) => ({
        status: item.status,
        date: item.date,
        by: item.autor,
        note: item.note
    }))
});

const findReport = async (connection, reportId) => {
    const [rows] = await connection.execute(
        `SELECT
            r.folio,
            r.id_usuario,
            u.nombre AS nombre_usuario,
            r.titulo,
            c.nombre AS nombre_categoria,
            r.ubicacion,
            r.latitud,
            r.longitud,
            e.nombre AS nombre_estado,
            DATE_FORMAT(r.fecha_creacion, '%Y-%m-%d %H:%i') AS fecha_creacion
         FROM reportes r
         INNER JOIN usuarios u ON u.id_usuario = r.id_usuario
         INNER JOIN categorias c ON c.id_categoria = r.id_categoria
         INNER JOIN estados e ON e.id_estado = r.id_estado
         WHERE r.folio = ?`,
        [reportId]
    );

    if (rows.length === 0) return null;

    const [history] = await connection.execute(
        `SELECT
            e.nombre AS status,
            DATE_FORMAT(h.fecha_cambio, '%Y-%m-%d %H:%i') AS date,
            u.nombre AS autor,
            h.comentario AS note
         FROM historial_reportes h
         INNER JOIN estados e ON e.id_estado = h.id_estado_nuevo
         INNER JOIN usuarios u ON u.id_usuario = h.id_usuario
         WHERE h.id_reporte = (SELECT id_reporte FROM reportes WHERE folio = ?)
         ORDER BY h.fecha_cambio ASC, h.id_historial ASC`,
        [reportId]
    );

    return mapReport(rows[0], history);
};

router.get('/', async (req, res, next) => {
    try {
        const userId = Number(req.query.userId);

        if (!userId) {
            return res.status(400).json({
                success: false,
                message: 'Se requiere un usuario válido.'
            });
        }

        const [users] = await pool.execute(
            `SELECT r.nombre AS nombre_rol
             FROM usuarios u
             INNER JOIN roles r ON r.id_rol = u.id_rol
             WHERE u.id_usuario = ? AND u.activo = TRUE`,
            [userId]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'El usuario no existe o está inactivo.'
            });
        }

        const isAuthorized = users[0].nombre_rol === 'Usuario autorizado';
        const conditions = isAuthorized ? '' : 'WHERE r.id_usuario = ?';
        const params = isAuthorized ? [] : [userId];

        const [rows] = await pool.execute(
            `SELECT
                r.folio,
                r.id_usuario,
                u.nombre AS nombre_usuario,
                r.titulo,
                c.nombre AS nombre_categoria,
                r.ubicacion,
                r.latitud,
                r.longitud,
                e.nombre AS nombre_estado,
                DATE_FORMAT(r.fecha_creacion, '%Y-%m-%d %H:%i') AS fecha_creacion
             FROM reportes r
             INNER JOIN usuarios u ON u.id_usuario = r.id_usuario
             INNER JOIN categorias c ON c.id_categoria = r.id_categoria
             INNER JOIN estados e ON e.id_estado = r.id_estado
             ${conditions}
             ORDER BY r.fecha_creacion DESC`,
            params
        );

        const reports = await Promise.all(rows.map(async (row) => {
            const report = await findReport(pool, row.folio);
            return report;
        }));

        return res.json({ success: true, reports });
    } catch (error) {
        next(error);
    }
});

router.post('/', async (req, res, next) => {
    const connection = await pool.getConnection();

    try {
        const userId = Number(req.body.userId);
        const title = String(req.body.title || '').trim();
        const description = String(req.body.description || '').trim();
        const categoryName = String(req.body.category || '').trim();
        const zone = String(req.body.zone || '').trim();
        const locationRef = String(req.body.locationRef || '').trim();
        const locationConfirmed = Boolean(req.body.locationConfirmed);
        const coords = req.body.coords || {};

        if (!userId || !title || !description || !categoryName || !zone || !locationRef || !locationConfirmed) {
            return res.status(400).json({
                success: false,
                message: 'Completa todos los campos y confirma la ubicación.'
            });
        }

        const categoryId = await getCatalogId(
            connection,
            'categorias',
            categoryName,
            categoryMap[categoryName] || 'Otros'
        );
        const sedeName = zone.match(/Sede\s+([^ (]+)/i)?.[1] || zone;
        const sedeId = await getCatalogId(connection, 'sedes', sedeName, 'Salamanca');
        const statusId = await getStatusId(connection, 'Reportado');

        if (!categoryId || !sedeId || !statusId) {
            return res.status(500).json({
                success: false,
                message: 'No se encontraron los catálogos necesarios en la base de datos.'
            });
        }

        const folio = `CIUD-${new Date().getFullYear()}-${Date.now()}`;
        const ubicacion = `${zone} — ${locationRef}`;
        const latitud = Number.isFinite(Number(coords.x)) ? Number(coords.x) : null;
        const longitud = Number.isFinite(Number(coords.y)) ? Number(coords.y) : null;

        await connection.beginTransaction();

        const [result] = await connection.execute(
            `INSERT INTO reportes
                (folio, id_usuario, id_categoria, id_sede, id_estado,
                 titulo, descripcion, ubicacion, latitud, longitud, ubicacion_confirmada)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
            [folio, userId, categoryId, sedeId, statusId, title, description, ubicacion, latitud, longitud]
        );

        await connection.execute(
            `INSERT INTO historial_reportes
                (id_reporte, id_usuario, id_estado_nuevo, comentario)
             VALUES (?, ?, ?, ?)`,
            [result.insertId, userId, statusId, 'Reporte registrado y ubicación confirmada por el ciudadano.']
        );

        await connection.commit();

        return res.status(201).json({
            success: true,
            report: await findReport(connection, folio)
        });
    } catch (error) {
        await connection.rollback();
        next(error);
    } finally {
        connection.release();
    }
});

router.patch('/:folio/status', async (req, res, next) => {
    const connection = await pool.getConnection();

    try {
        const userId = Number(req.body.userId);
        const statusName = String(req.body.status || '').trim();
        const note = String(req.body.note || '').trim();

        const [authorized] = await connection.execute(
            `SELECT u.id_usuario
             FROM usuarios u
             INNER JOIN roles r ON r.id_rol = u.id_rol
             WHERE u.id_usuario = ? AND u.activo = TRUE AND r.nombre = 'Usuario autorizado'`,
            [userId]
        );

        if (authorized.length === 0) {
            return res.status(403).json({
                success: false,
                message: 'Solo los usuarios autorizados pueden actualizar estados.'
            });
        }

        const newStatusId = await getStatusId(connection, statusName);
        if (!newStatusId) {
            return res.status(400).json({
                success: false,
                message: 'El estado indicado no existe.'
            });
        }

        const [current] = await connection.execute(
            'SELECT id_reporte, id_estado FROM reportes WHERE folio = ?',
            [req.params.folio]
        );

        if (current.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Reporte no encontrado.'
            });
        }

        await connection.beginTransaction();

        await connection.execute(
            `UPDATE reportes
             SET id_estado = ?, fecha_resolucion = IF(? = 'Resuelto', CURRENT_TIMESTAMP, NULL)
             WHERE id_reporte = ?`,
            [newStatusId, statusName, current[0].id_reporte]
        );

        await connection.execute(
            `INSERT INTO historial_reportes
                (id_reporte, id_usuario, id_estado_anterior, id_estado_nuevo, comentario)
             VALUES (?, ?, ?, ?, ?)`,
            [current[0].id_reporte, userId, current[0].id_estado, newStatusId, note || `Estado actualizado a ${statusName}.`]
        );

        await connection.commit();

        return res.json({
            success: true,
            report: await findReport(connection, req.params.folio)
        });
    } catch (error) {
        await connection.rollback();
        next(error);
    } finally {
        connection.release();
    }
});

export default router;
