/**
 * SCRIPT DE PRUEBA DE CONEXIÓN
 * Verifica que la base de datos esté lista antes de generar datos
 */

const mysql = require('mysql2/promise');

const dbConfig = {
    host: 'localhost',
    user: 'root',
    password: '', // Cambiar si tienes contraseña
    database: 'adopcion_animal_db'
};

async function testConexion() {
    console.log('\n🔍 Verificando configuración de la base de datos...\n');
    
    try {
        // Intentar conectar
        console.log('1️⃣  Conectando a MySQL...');
        const connection = await mysql.createConnection(dbConfig);
        console.log('   ✅ Conexión establecida exitosamente\n');
        
        // Verificar que la base de datos existe
        console.log('2️⃣  Verificando base de datos...');
        const [databases] = await connection.query('SHOW DATABASES LIKE ?', [dbConfig.database]);
        if (databases.length === 0) {
            console.log('   ❌ La base de datos no existe');
            console.log('   💡 Ejecuta primero el script SQL de creación de la base de datos\n');
            await connection.end();
            return false;
        }
        console.log(`   ✅ Base de datos "${dbConfig.database}" encontrada\n`);
        
        // Verificar tablas requeridas
        console.log('3️⃣  Verificando estructura de tablas...');
        const tablasRequeridas = [
            'dim_fecha',
            'usuarios',
            'fundaciones',
            'mascotas',
            'adopciones',
            'donaciones',
            'seguimientos',
            'cuidados_temporales'
        ];
        
        const [tables] = await connection.query('SHOW TABLES');
        const tablasExistentes = tables.map(t => Object.values(t)[0]);
        
        let todasExisten = true;
        for (const tabla of tablasRequeridas) {
            if (tablasExistentes.includes(tabla)) {
                console.log(`   ✅ ${tabla}`);
            } else {
                console.log(`   ❌ ${tabla} (falta)`);
                todasExisten = false;
            }
        }
        
        if (!todasExisten) {
            console.log('\n   ❌ Faltan tablas requeridas');
            console.log('   💡 Ejecuta el script SQL completo primero\n');
            await connection.end();
            return false;
        }
        
        console.log('\n4️⃣  Verificando registros existentes...');
        let hayDatos = false;
        for (const tabla of tablasRequeridas) {
            const [result] = await connection.query(`SELECT COUNT(*) as count FROM ${tabla}`);
            const count = result[0].count;
            if (count > 0) {
                console.log(`   ⚠️  ${tabla}: ${count} registros existentes`);
                hayDatos = true;
            } else {
                console.log(`   ✅ ${tabla}: vacía`);
            }
        }
        
        if (hayDatos) {
            console.log('\n   ⚠️  ADVERTENCIA: Ya existen datos en algunas tablas');
            console.log('   💡 Si quieres empezar limpio, ejecuta:');
            console.log('      TRUNCATE TABLE [nombre_tabla];');
            console.log('   O en phpMyAdmin: vaciar las tablas\n');
        }
        
        // Verificar espacio disponible
        console.log('\n5️⃣  Estimando espacio requerido...');
        const espacioEstimado = 2.5; // GB aproximados
        console.log(`   📊 Espacio estimado necesario: ~${espacioEstimado} GB`);
        console.log('   💡 Asegúrate de tener suficiente espacio en disco\n');
        
        await connection.end();
        
        console.log('╔════════════════════════════════════════════════════════════╗');
        console.log('║  ✅ VERIFICACIÓN COMPLETADA                               ║');
        console.log('║  La base de datos está lista para generar datos          ║');
        console.log('╚════════════════════════════════════════════════════════════╝\n');
        console.log('▶️  Ejecuta: npm start\n');
        
        return true;
        
    } catch (error) {
        console.log('\n❌ Error de conexión:');
        console.log(`   ${error.message}\n`);
        
        if (error.code === 'ECONNREFUSED') {
            console.log('💡 Soluciones posibles:');
            console.log('   1. Asegúrate de que XAMPP esté corriendo');
            console.log('   2. Inicia el servicio MySQL en XAMPP');
            console.log('   3. Verifica que el puerto 3306 esté disponible\n');
        } else if (error.code === 'ER_ACCESS_DENIED_ERROR') {
            console.log('💡 Soluciones posibles:');
            console.log('   1. Verifica el usuario y contraseña en dbConfig');
            console.log('   2. Usuario por defecto en XAMPP: root (sin contraseña)');
            console.log('   3. Cambia la contraseña en el archivo si es necesario\n');
        } else if (error.code === 'ER_BAD_DB_ERROR') {
            console.log('💡 Soluciones posibles:');
            console.log('   1. Crea la base de datos primero');
            console.log('   2. Ejecuta el script SQL de creación');
            console.log('   3. O crea manualmente en phpMyAdmin\n');
        }
        
        return false;
    }
}

// Ejecutar prueba
testConexion().then(success => {
    process.exit(success ? 0 : 1);
});