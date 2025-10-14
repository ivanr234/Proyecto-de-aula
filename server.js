/**
 * BACKEND - SISTEMA DE ADOPCIÓN Y CUIDADO ANIMAL
 * API REST con Node.js + Express + MySQL
 * 
 * INSTALACIÓN:
 * npm install express mysql2 cors dotenv bcryptjs jsonwebtoken
 * 
 * EJECUCIÓN:
 * node server.js
 */

const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Configuración de la base de datos
const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'adopcion_animal_db',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
};

// Pool de conexiones
const pool = mysql.createPool(dbConfig);

// Middleware de autenticación
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Token no proporcionado' });
    }

    jwt.verify(token, process.env.JWT_SECRET || 'secret_key_change_in_production', (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Token inválido' });
        }
        req.user = user;
        next();
    });
};

// ============================================
// RUTAS DE AUTENTICACIÓN
// ============================================

// Registro de usuario
app.post('/api/auth/register', async (req, res) => {
    try {
        const { nombre, apellido, correo, telefono, direccion, ciudad, rol, contrasena } = req.body;

        // Validar datos requeridos
        if (!nombre || !apellido || !correo || !contrasena) {
            return res.status(400).json({ error: 'Faltan campos requeridos' });
        }

        // Hashear contraseña
        const hashedPassword = await bcrypt.hash(contrasena, 10);

        const [result] = await pool.query(
            `INSERT INTO usuarios (nombre, apellido, correo, telefono, direccion, ciudad, rol, contrasena) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [nombre, apellido, correo, telefono, direccion, ciudad, rol || 'adoptante', hashedPassword]
        );

        res.status(201).json({
            message: 'Usuario registrado exitosamente',
            userId: result.insertId
        });
    } catch (error) {
        console.error('Error en registro:', error);
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).json({ error: 'El correo ya está registrado' });
        } else {
            res.status(500).json({ error: 'Error al registrar usuario' });
        }
    }
});

// Login
app.post('/api/auth/login', async (req, res) => {
    try {
        const { correo, contrasena } = req.body;

        const [users] = await pool.query(
            'SELECT * FROM usuarios WHERE correo = ? AND estado = "activo"',
            [correo]
        );

        if (users.length === 0) {
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }

        const user = users[0];
        const validPassword = await bcrypt.compare(contrasena, user.contrasena);

        if (!validPassword) {
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }

        const token = jwt.sign(
            { id: user.id, correo: user.correo, rol: user.rol },
            process.env.JWT_SECRET || 'secret_key_change_in_production',
            { expiresIn: '24h' }
        );

        res.json({
            token,
            user: {
                id: user.id,
                nombre: user.nombre,
                apellido: user.apellido,
                correo: user.correo,
                rol: user.rol
            }
        });
    } catch (error) {
        console.error('Error en login:', error);
        res.status(500).json({ error: 'Error al iniciar sesión' });
    }
});

// ============================================
// RUTAS DE DASHBOARD Y ESTADÍSTICAS
// ============================================

// Dashboard principal
app.get('/api/dashboard/stats', async (req, res) => {
    try {
        const [stats] = await pool.query('SELECT * FROM vista_dashboard_ejecutivo');
        res.json(stats[0] || {});
    } catch (error) {
        console.error('Error obteniendo estadísticas:', error);
        res.status(500).json({ error: 'Error al obtener estadísticas' });
    }
});

// KPIs de adopción mensual
app.get('/api/dashboard/kpis-adopcion', async (req, res) => {
    try {
        const [kpis] = await pool.query(`
            SELECT * FROM vista_kpis_adopcion_mensual 
            ORDER BY anio DESC, mes DESC 
            LIMIT 12
        `);
        res.json(kpis);
    } catch (error) {
        console.error('Error obteniendo KPIs de adopción:', error);
        res.status(500).json({ error: 'Error al obtener KPIs' });
    }
});

// KPIs de donaciones mensual
app.get('/api/dashboard/kpis-donaciones', async (req, res) => {
    try {
        const [kpis] = await pool.query(`
            SELECT * FROM vista_kpis_donaciones_mensual 
            ORDER BY anio DESC, mes DESC 
            LIMIT 12
        `);
        res.json(kpis);
    } catch (error) {
        console.error('Error obteniendo KPIs de donaciones:', error);
        res.status(500).json({ error: 'Error al obtener KPIs' });
    }
});

// Performance de fundaciones
app.get('/api/dashboard/fundaciones-performance', async (req, res) => {
    try {
        const [fundaciones] = await pool.query('SELECT * FROM vista_performance_fundaciones');
        res.json(fundaciones);
    } catch (error) {
        console.error('Error obteniendo performance de fundaciones:', error);
        res.status(500).json({ error: 'Error al obtener datos' });
    }
});

// ============================================
// RUTAS DE MASCOTAS
// ============================================

// Obtener todas las mascotas disponibles
app.get('/api/mascotas', async (req, res) => {
    try {
        const { especie, ciudad, tamano, limit = 50, offset = 0 } = req.query;
        
        let query = 'SELECT * FROM vista_mascotas_disponibles WHERE 1=1';
        const params = [];

        if (especie) {
            query += ' AND especie = ?';
            params.push(especie);
        }
        if (ciudad) {
            query += ' AND ciudad = ?';
            params.push(ciudad);
        }
        if (tamano) {
            query += ' AND tamano = ?';
            params.push(tamano);
        }

        query += ' LIMIT ? OFFSET ?';
        params.push(parseInt(limit), parseInt(offset));

        const [mascotas] = await pool.query(query, params);
        res.json(mascotas);
    } catch (error) {
        console.error('Error obteniendo mascotas:', error);
        res.status(500).json({ error: 'Error al obtener mascotas' });
    }
});

// Obtener mascota por ID
app.get('/api/mascotas/:id', async (req, res) => {
    try {
        const [mascotas] = await pool.query(
            `SELECT m.*, f.nombre as fundacion_nombre, f.telefono as fundacion_telefono, 
                    f.ciudad as fundacion_ciudad, f.contacto as fundacion_contacto
             FROM mascotas m
             JOIN fundaciones f ON m.fundacion_id = f.id
             WHERE m.id = ?`,
            [req.params.id]
        );

        if (mascotas.length === 0) {
            return res.status(404).json({ error: 'Mascota no encontrada' });
        }

        res.json(mascotas[0]);
    } catch (error) {
        console.error('Error obteniendo mascota:', error);
        res.status(500).json({ error: 'Error al obtener mascota' });
    }
});

// Crear nueva mascota
app.post('/api/mascotas', authenticateToken, async (req, res) => {
    try {
        const {
            fundacion_id, nombre, especie, raza, edad_anos, edad_meses,
            sexo, tamano, color, descripcion, condiciones_especiales,
            esterilizado, vacunado, desparasitado
        } = req.body;

        const [result] = await pool.query(
            `INSERT INTO mascotas (fundacion_id, nombre, especie, raza, edad_anos, edad_meses, 
                                   sexo, tamano, color, descripcion, condiciones_especiales, 
                                   esterilizado, vacunado, desparasitado, fecha_ingreso)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURDATE())`,
            [fundacion_id, nombre, especie, raza, edad_anos, edad_meses, sexo, tamano, 
             color, descripcion, condiciones_especiales, esterilizado, vacunado, desparasitado]
        );

        res.status(201).json({
            message: 'Mascota registrada exitosamente',
            mascotaId: result.insertId
        });
    } catch (error) {
        console.error('Error creando mascota:', error);
        res.status(500).json({ error: 'Error al registrar mascota' });
    }
});

// Actualizar mascota
app.put('/api/mascotas/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const campos = req.body;
        
        const sets = Object.keys(campos).map(key => `${key} = ?`).join(', ');
        const valores = Object.values(campos);
        valores.push(id);

        await pool.query(`UPDATE mascotas SET ${sets} WHERE id = ?`, valores);

        res.json({ message: 'Mascota actualizada exitosamente' });
    } catch (error) {
        console.error('Error actualizando mascota:', error);
        res.status(500).json({ error: 'Error al actualizar mascota' });
    }
});

// ============================================
// RUTAS DE ADOPCIONES
// ============================================

// Obtener todas las adopciones
app.get('/api/adopciones', authenticateToken, async (req, res) => {
    try {
        const { usuario_id, estado, limit = 50 } = req.query;
        
        let query = `
            SELECT a.*, m.nombre as mascota_nombre, m.especie, m.raza,
                   u.nombre as usuario_nombre, u.apellido as usuario_apellido,
                   f.nombre as fundacion_nombre
            FROM adopciones a
            JOIN mascotas m ON a.mascota_id = m.id
            JOIN usuarios u ON a.usuario_id = u.id
            JOIN fundaciones f ON a.fundacion_id = f.id
            WHERE 1=1
        `;
        const params = [];

        if (usuario_id) {
            query += ' AND a.usuario_id = ?';
            params.push(usuario_id);
        }
        if (estado) {
            query += ' AND a.estado = ?';
            params.push(estado);
        }

        query += ' ORDER BY a.fecha_solicitud DESC LIMIT ?';
        params.push(parseInt(limit));

        const [adopciones] = await pool.query(query, params);
        res.json(adopciones);
    } catch (error) {
        console.error('Error obteniendo adopciones:', error);
        res.status(500).json({ error: 'Error al obtener adopciones' });
    }
});

// Crear solicitud de adopción
app.post('/api/adopciones', authenticateToken, async (req, res) => {
    try {
        const { mascota_id, fundacion_id, comentarios } = req.body;
        const usuario_id = req.user.id;

        // Verificar que la mascota esté disponible
        const [mascotas] = await pool.query(
            'SELECT estado FROM mascotas WHERE id = ?',
            [mascota_id]
        );

        if (mascotas.length === 0 || mascotas[0].estado !== 'disponible') {
            return res.status(400).json({ error: 'Mascota no disponible para adopción' });
        }

        const [result] = await pool.query(
            `INSERT INTO adopciones (usuario_id, mascota_id, fundacion_id, comentarios, estado)
             VALUES (?, ?, ?, ?, 'solicitada')`,
            [usuario_id, mascota_id, fundacion_id, comentarios]
        );

        // Actualizar estado de la mascota
        await pool.query(
            'UPDATE mascotas SET estado = "en_proceso" WHERE id = ?',
            [mascota_id]
        );

        res.status(201).json({
            message: 'Solicitud de adopción enviada exitosamente',
            adopcionId: result.insertId
        });
    } catch (error) {
        console.error('Error creando adopción:', error);
        res.status(500).json({ error: 'Error al crear solicitud' });
    }
});

// Actualizar estado de adopción
app.put('/api/adopciones/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { estado, motivo_rechazo } = req.body;

        let query = 'UPDATE adopciones SET estado = ?';
        const params = [estado];

        if (estado === 'aprobada') {
            query += ', fecha_aprobacion = NOW()';
        } else if (estado === 'completada') {
            query += ', fecha_entrega = NOW(), compromiso_firmado = 1';
        } else if (estado === 'rechazada' && motivo_rechazo) {
            query += ', motivo_rechazo = ?';
            params.push(motivo_rechazo);
        }

        query += ' WHERE id = ?';
        params.push(id);

        await pool.query(query, params);

        // Actualizar estado de la mascota según corresponda
        if (estado === 'completada') {
            const [adopcion] = await pool.query(
                'SELECT mascota_id FROM adopciones WHERE id = ?',
                [id]
            );
            await pool.query(
                'UPDATE mascotas SET estado = "adoptado" WHERE id = ?',
                [adopcion[0].mascota_id]
            );
        } else if (estado === 'rechazada' || estado === 'cancelada') {
            const [adopcion] = await pool.query(
                'SELECT mascota_id FROM adopciones WHERE id = ?',
                [id]
            );
            await pool.query(
                'UPDATE mascotas SET estado = "disponible" WHERE id = ?',
                [adopcion[0].mascota_id]
            );
        }

        res.json({ message: 'Estado de adopción actualizado' });
    } catch (error) {
        console.error('Error actualizando adopción:', error);
        res.status(500).json({ error: 'Error al actualizar adopción' });
    }
});

// ============================================
// RUTAS DE DONACIONES
// ============================================

// Obtener donaciones
app.get('/api/donaciones', async (req, res) => {
    try {
        const { fundacion_id, limit = 50 } = req.query;
        
        let query = `
            SELECT d.*, u.nombre as usuario_nombre, u.apellido as usuario_apellido,
                   f.nombre as fundacion_nombre
            FROM donaciones d
            JOIN usuarios u ON d.usuario_id = u.id
            JOIN fundaciones f ON d.fundacion_id = f.id
            WHERE 1=1
        `;
        const params = [];

        if (fundacion_id) {
            query += ' AND d.fundacion_id = ?';
            params.push(fundacion_id);
        }

        query += ' ORDER BY d.fecha DESC LIMIT ?';
        params.push(parseInt(limit));

        const [donaciones] = await pool.query(query, params);
        res.json(donaciones);
    } catch (error) {
        console.error('Error obteniendo donaciones:', error);
        res.status(500).json({ error: 'Error al obtener donaciones' });
    }
});

// Crear donación
app.post('/api/donaciones', authenticateToken, async (req, res) => {
    try {
        const { fundacion_id, monto, metodo_pago, mensaje, anonima } = req.body;
        const usuario_id = req.user.id;

        const referencia = `REF-${Date.now()}-${usuario_id}`;

        const [result] = await pool.query(
            `INSERT INTO donaciones (usuario_id, fundacion_id, monto, metodo_pago, 
                                     referencia_pago, mensaje, anonima, estado)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'completada')`,
            [usuario_id, fundacion_id, monto, metodo_pago, referencia, mensaje, anonima || 0]
        );

        res.status(201).json({
            message: 'Donación procesada exitosamente',
            donacionId: result.insertId,
            referencia
        });
    } catch (error) {
        console.error('Error procesando donación:', error);
        res.status(500).json({ error: 'Error al procesar donación' });
    }
});

// ============================================
// RUTAS DE FUNDACIONES
// ============================================

// Obtener todas las fundaciones
app.get('/api/fundaciones', async (req, res) => {
    try {
        const { ciudad } = req.query;
        
        let query = 'SELECT * FROM fundaciones WHERE estado = "activa"';
        const params = [];

        if (ciudad) {
            query += ' AND ciudad = ?';
            params.push(ciudad);
        }

        const [fundaciones] = await pool.query(query, params);
        res.json(fundaciones);
    } catch (error) {
        console.error('Error obteniendo fundaciones:', error);
        res.status(500).json({ error: 'Error al obtener fundaciones' });
    }
});

// Obtener fundación por ID
app.get('/api/fundaciones/:id', async (req, res) => {
    try {
        const [fundaciones] = await pool.query(
            'SELECT * FROM fundaciones WHERE id = ?',
            [req.params.id]
        );

        if (fundaciones.length === 0) {
            return res.status(404).json({ error: 'Fundación no encontrada' });
        }

        res.json(fundaciones[0]);
    } catch (error) {
        console.error('Error obteniendo fundación:', error);
        res.status(500).json({ error: 'Error al obtener fundación' });
    }
});

// ============================================
// RUTAS DE SEGUIMIENTOS
// ============================================

// Obtener seguimientos
app.get('/api/seguimientos', authenticateToken, async (req, res) => {
    try {
        const { adopcion_id } = req.query;
        
        let query = `
            SELECT s.*, a.mascota_id, m.nombre as mascota_nombre,
                   u.nombre as realizado_por_nombre
            FROM seguimientos s
            JOIN adopciones a ON s.adopcion_id = a.id
            JOIN mascotas m ON a.mascota_id = m.id
            LEFT JOIN usuarios u ON s.realizado_por = u.id
            WHERE 1=1
        `;
        const params = [];

        if (adopcion_id) {
            query += ' AND s.adopcion_id = ?';
            params.push(adopcion_id);
        }

        query += ' ORDER BY s.fecha_seguimiento DESC';

        const [seguimientos] = await pool.query(query, params);
        res.json(seguimientos);
    } catch (error) {
        console.error('Error obteniendo seguimientos:', error);
        res.status(500).json({ error: 'Error al obtener seguimientos' });
    }
});

// Crear seguimiento
app.post('/api/seguimientos', authenticateToken, async (req, res) => {
    try {
        const { adopcion_id, tipo_seguimiento, observaciones, estado_mascota } = req.body;
        const realizado_por = req.user.id;

        const [result] = await pool.query(
            `INSERT INTO seguimientos (adopcion_id, fecha_seguimiento, tipo_seguimiento, 
                                       observaciones, estado_mascota, realizado_por)
             VALUES (?, CURDATE(), ?, ?, ?, ?)`,
            [adopcion_id, tipo_seguimiento, observaciones, estado_mascota, realizado_por]
        );

        res.status(201).json({
            message: 'Seguimiento registrado exitosamente',
            seguimientoId: result.insertId
        });
    } catch (error) {
        console.error('Error creando seguimiento:', error);
        res.status(500).json({ error: 'Error al registrar seguimiento' });
    }
});

// ============================================
// SERVIDOR
// ============================================

app.listen(PORT, () => {
    console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`);
    console.log(`📊 Dashboard disponible en http://localhost:${PORT}`);
});

// Manejo de errores no capturados
process.on('unhandledRejection', (error) => {
    console.error('Error no manejado:', error);
});