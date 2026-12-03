# CONSTITUTION.md — STORE LA MANSIÓN

> **Etapa SDD:** 1. Constitución  
> **Propósito:** definir reglas y restricciones para el equipo y los agentes de IA.

| Campo    |     Valor |
| Proyecto |STORE LA MANSIÓN — Aplicación web/móvil de gestión y comercio electrónico |
| Versión | 1.1 |
| Responsable |Equipo de desarrollo STORE LA MANSIÓN |
| Fecha |2026-11-27|
| Estado | Borrador-pendiente |

## 1. Propósito

Esta constitución define los principios, tecnologías, restricciones y criterios que deben respetarse durante el desarrollo y mantenimiento de STORE LA MANSIÓN. Aplica al frontend, backend, base de datos, aplicación móvil, integraciones externas y a cualquier persona o agente de IA que intervenga en el proyecto.

STORE LA MANSIÓN busca centralizar y facilitar la gestión de productos, existencias, clientes, ventas, pedidos, compras, pagos y domicilios, además de ofrecer una experiencia de compra digital clara, segura y adaptable a diferentes dispositivos.
1.1 Funcionalidad especial: MI VESTIDOR
MI VESTIDOR será el probador virtual en tiempo real de STORE LA MANSIÓN. Su objetivo es permitir que el cliente visualice una representación dinámica de una prenda sobre su cuerpo mientras se observa mediante la cámara de su dispositivo.

MI VESTIDOR no se define como una función para subir una fotografía y recibir una imagen editada. La experiencia deseada es una vista en vivo: la persona debe poder moverse y la representación de la prenda debe acompañar sus movimientos con la menor latencia técnicamente posible.

Ubicación: el acceso a MI VESTIDOR estará dentro del detalle del producto, mediante una opción como «Probar en MI VESTIDOR». El probador debe recibir el producto que el cliente está consultando y utilizar sus recursos visuales compatibles.

Flujo funcional esperado:
1. El cliente navega por las categorías y abre el detalle de un producto.
2. En el detalle encuentra la opción «Probar en MI VESTIDOR», cuando el producto sea compatible.
3. Antes de activar la cámara, la interfaz explica su uso y solicita el permiso correspondiente.
4. Se muestra la transmisión de cámara en vivo.
5. El sistema representa la prenda seleccionada sobre el cuerpo del cliente.
6. La representación debe seguir los movimientos de la persona; no debe quedarse como una imagen fija pegada a la pantalla.
7. Si la solución técnica lo permite, el cliente puede cambiar de prenda sin cerrar la experiencia.
8. El cliente puede cerrar MI VESTIDOR, volver al detalle, seleccionar una variante disponible y agregar el producto al carrito mediante el proceso de compra existente.
Alcance inicial: se construirá primero un prototipo técnico con una prenda y un dispositivo. La compatibilidad con otras prendas, tallas, colores y categorías se ampliará únicamente después de validar los resultados.

Transparencia: MI VESTIDOR ofrece una simulación visual. No garantiza la talla correcta, las medidas corporales, la caída física exacta de la tela ni el ajuste real de la prenda.

## 2. Tecnologías obligatorias

### Tecnología

- React
- Material UI (MUI)
- Node.js + Express
- PostgreSQL en Neon
- JavaScript
- Flutter
- Git y GitHub
- MediaPipe
- Three.js
- WebGL
- API de cámara del navegador (getUserMedia)

### Uso

- Biblioteca para construir la interfaz web y el catálogo.
- Biblioteca de componentes para la interfaz administrativa.
- Entorno de ejecución y framework para el backend y la API.
- Sistema de gestión de base de datos.
- Lenguaje de programación para frontend y backend.
- Framework para el desarrollo de la aplicación móvil.
- Control de versiones y alojamiento del repositorio.
- Herramienta para detectar el cuerpo y seguir los movimientos del usuario.
- Biblioteca para representar prendas y modelos tridimensionales.
- Tecnología para renderizar gráficos y elementos visuales en tiempo real.
- API para acceder a la cámara del dispositivo y obtener video en vivo.

### Justificación

- Permite crear interfaces dinámicas y reutilizables.
- Facilita la construcción de interfaces consistentes y reutilizables.
- Permite crear servicios y rutas para comunicar el frontend con la base de datos.
- Permite almacenar, consultar y administrar la información del negocio.
- Permite desarrollar la lógica de la aplicación en ambas partes del sistema.
- Permite construir la aplicación móvil.
- Permite registrar cambios y colaborar en el desarrollo.
- Permite identificar puntos corporales y reconocer movimientos.
- Facilita la creación y visualización de prendas en 3D.
- Permite representar prendas virtuales sobre la imagen de la cámara.
- Permite capturar video en directo desde la cámara del usuario.


**Nota:** Las tecnologías relacionadas con Mi Vestidor se consideran propuestas para el desarrollo del probador virtual en tiempo real. Su implementación deberá validarse mediante pruebas de funcionamiento y compatibilidad.


## 3. Principios de desarrollo

Organización modular: cada funcionalidad debe estar separada según su responsabilidad.
Separación de responsabilidades: la interfaz no debe contener lógica de negocio del servidor ni credenciales privadas.
Reutilización: utilizar los componentes, servicios, datos y modelos existentes antes de crear otros nuevos.
Integridad de datos: los productos, variantes, precios y existencias deben provenir del catálogo y de la base de datos real.
Compatibilidad: las interfaces deben adaptarse a los dispositivos y tamaños de pantalla soportados por el proyecto.
Accesibilidad: las funciones principales deben poder utilizarse con controles claros y mensajes comprensibles.
Manejo de errores: informar los errores sin bloquear otras funcionalidades del sistema.
Pruebas: validar los cambios antes de integrarlos a producción.
Documentación: mantener actualizados los documentos técnicos y funcionales afectados por cada cambio.
Implementación incremental: dividir las funcionalidades grandes en tareas pequeñas, verificables y aprobables.

## 4. Convenciones de programación

Archivos: respetar la estructura y las convenciones de nombres que ya utiliza el repositorio.
Variables y funciones: utilizar nombres descriptivos y mantener un criterio consistente.
Componentes React: utilizar componentes funcionales y hooks siguiendo los patrones existentes.
Backend: separar rutas, controladores, servicios y acceso a datos según la arquitectura actual.
Estilos: reutilizar el sistema de diseño existente y evitar estilos duplicados.
Servicios externos: centralizar las integraciones y nunca exponer credenciales privadas en el frontend.
Documentación: explicar el propósito de los archivos y los cambios relevantes.

## 5. Restricciones no negociables

El proyecto **NO** debe:

Cambiar tecnologías principales o arquitectura sin autorización.
Duplicar módulos, tablas, rutas o componentes que ya existan.
Inventar productos, variantes, tallas, colores, precios o existencias.
Exponer claves API, contraseñas, tokens o secretos en el frontend o en el repositorio.
Activar la cámara sin una acción explícita y permiso del usuario.
Transmitir video a servicios externos sin informar al usuario y obtener su consentimiento.
Grabar o conservar el video del cliente por defecto.
Usar el video para identificar personas, reconocimiento de identidad o finalidades distintas a la prueba virtual.
Presentar una fotografía editada, una imagen estática o una superposición fija como si fuera un probador en tiempo real.
Afirmar que la simulación garantiza la talla o el ajuste físico de la prenda.
Modificar el inventario o los datos comerciales a partir del resultado visual.
Permitir que un error de MI VESTIDOR impida navegar, consultar productos o comprar.
Integrar servicios de pago sin aprobación previa del equipo.


## 6. Seguridad y privacidad

6.1 Datos que puede utilizar MI VESTIDOR
- Video en vivo capturado durante la sesión, únicamente después de que el usuario autorice el uso de la cámara.
- Identificador del producto seleccionado.
- Imágenes o recursos visuales de la prenda provenientes del catálogo.
- Datos técnicos necesarios para mantener y finalizar la sesión.

6.2 Reglas obligatorias
1. Explicar al usuario por qué se necesita la cámara antes de solicitar el permiso.
2. Solicitar autorización explícita antes de iniciar la transmisión.
3. Informar si el video se procesa en el dispositivo o se envía a un servidor o proveedor externo.
4. No grabar ni guardar el video por defecto.
5. Permitir cerrar el probador en cualquier momento.
6. Detener la cámara y liberar sus recursos al cerrar MI VESTIDOR o abandonar la vista.
7. Si se utiliza un servicio externo, revisar sus términos, privacidad, retención de datos y condiciones de uso antes de producción.
8. Proteger las comunicaciones mediante conexiones seguras.
9. No incluir video, imágenes personales, tokens ni credenciales en los registros de errores.
10. Mantener disponible la compra tradicional para quienes no quieran utilizar la cámara.

6.3 Cámara y permisos
- La cámara solo se activa cuando el cliente selecciona «Probar en MI VESTIDOR».
- En producción, el acceso web a la cámara requiere HTTPS.
- Si el usuario deniega el permiso o el dispositivo no tiene cámara, se debe mostrar un mensaje claro.
- Debe existir un control visible para detener la cámara.
- El usuario puede cerrar el probador y regresar al detalle del producto sin perder el flujo normal de compra.

## 7. Reglas para el uso de IA

Leer CONSTITUTION.md y PROJECT_SPEC.md antes de implementar.
Respetar las tecnologías y restricciones aprobadas.
No agregar funcionalidades por iniciativa propia.
Solicitar aclaraciones ante contradicciones o decisiones importantes sin resolver.
Trabajar en una tarea verificable a la vez.
Explicar los archivos creados o modificados.
No declarar pruebas exitosas sin evidencia de ejecución.
Informar riesgos, limitaciones y decisiones técnicas.
No sustituir el requisito de video en vivo de MI VESTIDOR por una solución de fotografías.
No seleccionar ni contratar servicios de pago sin aprobación del equipo.
No afirmar que una herramienta de seguimiento corporal genera ropa virtual si esa capacidad no está demostrada.
Revisar el código existente antes de crear o modificar componentes.
Mantener la compra normal disponible aunque MI VESTIDOR no esté disponible.

## 8. Control de versiones

Repositorio: repositorio GitHub de STORE LA MANSIÓN.
Ramas: respetar las ramas de desarrollo y producción existentes.
Commits: utilizar mensajes claros que describan el cambio realizado.
Revisiones: los cambios que afecten arquitectura, base de datos, seguridad, privacidad o costos deben revisarse antes de integrarse a producción.

## 9. Gestión de cambios

Toda modificación importante de esta constitución debe seguir este proceso:
1. Registrar la modificación propuesta.
2. Explicar su justificación.
3. Evaluar el impacto en requerimientos, arquitectura, seguridad, privacidad, costos y pruebas.
4. Obtener aprobación del equipo.
5. Actualizar los documentos afectados.
6. Registrar el cambio en la tabla de historial.

 Fecha:
 2026-11-27

 Regla modificada:  
 Se incorpora MI VESTIDOR como probador virtual en tiempo real desde el detalle del producto 

 Justificación: 
 Definir el alcance funcional y las condiciones técnicas y de privacidad 

 Aprobó: 
 Pendiente 

## 10. Checklist de aprobación

- [x] Propósito y alcance del proyecto documentados.
- [ ] Tecnologías existentes verificadas en el repositorio.
- [x] Principios y convenciones documentados.
- [x] Restricciones explícitas.
- [x] Seguridad y privacidad consideradas.
- [ ] Reglas para el uso de IA aprobadas.
- [x] MI VESTIDOR definido como experiencia de cámara en vivo.
- [x] Preferencia por herramientas gratuitas y de código abierto documentada.
- [x] Limitaciones de las herramientas de seguimiento corporal documentadas.
- [x] No se ha aprobado ningún servicio comercial sin evaluación de costos.
- [ ] Constitución revisada por el equipo.

**Estado final:** En revisión.
