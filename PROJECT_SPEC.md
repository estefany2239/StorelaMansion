# PROJECT_SPEC.md — STORE LA MANSIÓN
> **Etapa SDD:** 2. Especificación  
> **Propósito:** definir qué construir, para quién, con qué requisitos y cómo comprobarlo.

| Campo | Valor |
| Proyecto | STORE LA MANSIÓN |
| Versión | 1.0 |
| Responsables | Estefany Arango Morales y Hannah Molina Valencia |
| Fecha | 2026-11-28 |
| Estado | Borrador para revisión |

## 1. Descripción general
STORE LA MANSIÓN es un sistema de gestión comercial compuesto por una aplicación web administrativa, una aplicación móvil y un catálogo digital para clientes. Su objetivo es centralizar los procesos de productos, variantes, stock, clientes, proveedores, compras, ventas, pedidos, pagos y domicilios.
También contempla **Mi Vestidor**, una funcionalidad de probador virtual que permitirá utilizar la cámara del dispositivo, realizar seguimiento corporal y visualizar prendas en tiempo real. Su viabilidad técnica deberá comprobarse durante la implementación.
El sistema está dirigido a la propietaria, al personal administrativo autorizado y a los clientes de la tienda.
## 2. Objetivos
**Objetivo general:** desarrollar un sistema de información que centralice los procesos comerciales y administrativos de STORE LA MANSIÓN mediante una aplicación web, una aplicación móvil y un catálogo digital, incorporando Mi Vestidor para mejorar la experiencia de compra.
**Objetivos específicos:**
1. Gestionar usuarios, roles y permisos.
2. Administrar productos y categorías.
3. Gestionar tallas, colores y variantes.
4. Administrar clientes y proveedores.
5. Gestionar compras, ventas y pedidos.
6. Administrar domicilios asociados a pedidos.
7. Desarrollar un catálogo digital para consultar productos.
8. Implementar Mi Vestidor mediante seguimiento corporal y visualización en tiempo real, previa validación técnica.
9. Proteger la información y garantizar su integridad y organización.
## 3. Usuarios y necesidades
- **Propietaria:** administra el negocio y supervisa las operaciones según sus permisos.
- **Personal administrativo:** gestiona las funcionalidades comerciales y administrativas autorizadas.
- **Clientes:** consultan el catálogo, exploran productos y utilizan las herramientas disponibles para mejorar su experiencia de compra.
**Problema:** la tienda necesita centralizar la información y facilitar el registro, consulta y seguimiento de sus procesos comerciales. Los clientes también necesitan una herramienta digital para consultar productos y elegir prendas.
**Beneficio esperado:** mejorar la organización de la información, facilitar las actividades administrativas, controlar los accesos y ofrecer un catálogo digital con una experiencia de prueba virtual, si Mi Vestidor resulta técnicamente viable.
## 4. Alcance
### Incluye
- Gestión de roles, permisos y usuarios.
- Gestión de productos, categorías, tallas, colores y variantes.
- Gestión de clientes y proveedores.
- Gestión de compras, ventas y pedidos.
- Gestión de domicilios y seguimiento de entregas.
- Catálogo digital con imágenes, características, precios y variantes disponibles.
- Mi Vestidor con cámara, seguimiento corporal y visualización de prendas en tiempo real.
- Aplicación web y móvil con las funcionalidades correspondientes al alcance aprobado.
### No incluye
- Garantizar que la representación virtual corresponda exactamente a la talla o ajuste físico real.
- Almacenar permanentemente o enviar a servidores las grabaciones o transmisiones de cámara.
- Activar la cámara sin autorización expresa del cliente.
- Sustituir el seguimiento en tiempo real por fotografías estáticas.
- Integrar pasarelas de pago o servicios externos no aprobados.
- Incorporar funcionalidades fuera del alcance sin aprobación del equipo.
## 5. Requisitos funcionales
| ID | Requisito | Descripción resumida |
| RF-01 | Roles | Crear, consultar, actualizar y administrar roles de usuario. |
| RF-02 | Permisos | Asignar y administrar los permisos asociados a cada rol. |
| RF-03 | Usuarios | Registrar, consultar y actualizar usuarios, credenciales y roles. |
| RF-04 | Productos | Registrar, consultar y administrar productos con nombre, precio, categoría, imágenes y demás información. |
| RF-05 | Categorías | Crear, consultar y actualizar categorías para clasificar productos. |
| RF-06 | Tallas | Administrar las tallas disponibles para las variantes. |
| RF-07 | Colores | Administrar los colores y su información visual para las variantes. |
| RF-08 | Clientes | Registrar, consultar y actualizar datos personales y de contacto de los clientes. |
| RF-09 | Proveedores | Registrar, consultar y actualizar información de proveedores, identificación y contacto. |
| RF-10 | Compras | Registrar y administrar compras con proveedor, productos, cantidades y precios. |
| RF-11 | Ventas | Registrar y consultar ventas con productos, cantidades, valores y cliente cuando corresponda. |
| RF-12 | Pedidos | Registrar, consultar y administrar pedidos con clientes, productos y cantidades. |
| RF-13 | Domicilios | Registrar y administrar direcciones, destinatarios y entregas asociadas a pedidos. |
| RF-14 | Catálogo digital | Permitir consultar productos, imágenes, características, precios y variantes disponibles. |
| RF-15 | Mi Vestidor | Solicitar autorización de cámara y permitir visualizar prendas sobre el cuerpo mediante seguimiento corporal en tiempo real, si existe compatibilidad. |
| RF-16 | Cierre de Mi Vestidor | Detener la cámara y el seguimiento corporal al cerrar la funcionalidad. |
## 6. Requisitos no funcionales
| ID | Requisito | Condición y verificación |
| RNF-01 | Rendimiento | Responder oportunamente a consultas y registros. Verificar mediante pruebas y medición de tiempos. |
| RNF-02 | Seguridad | Proteger información mediante autenticación, autorización y protección de credenciales. Probar accesos según roles y permisos. |
| RNF-03 | Usabilidad | Ofrecer interfaces claras e intuitivas. Verificar navegación, formularios y mensajes con usuarios. |
| RNF-04 | Mantenibilidad | Mantener código modular y organizado. Revisar archivos, responsabilidades y reutilización. |
| RNF-05 | Compatibilidad | Funcionar en navegadores y dispositivos definidos como compatibles y adaptarse a diferentes pantallas. |
| RNF-06 | Integridad | Evitar registros incompletos, asociaciones inválidas y operaciones inconsistentes. |
| RNF-07 | Privacidad de Mi Vestidor | Solicitar autorización de cámara y procesar el video sin almacenamiento permanente ni envío a servidores. Verificar permisos y cierre. |
| RNF-08 | Disponibilidad y tolerancia a errores | Informar incompatibilidades y errores sin impedir el uso de funcionalidades independientes, como el catálogo. |
## 7. Tecnologías
### Tecnologías utilizadas actualmente
| Tecnología | Uso |
| JavaScript | Desarrollo del frontend web y backend. |
| React | Interfaces de la aplicación web. |
| Vite | Desarrollo y construcción del frontend. |
| Material UI (MUI) | Componentes de interfaz web. |
| Node.js | Entorno de ejecución del backend. |
| Express.js | Desarrollo de la API REST. |
| PostgreSQL | Almacenamiento relacional. |
| Neon | Alojamiento de PostgreSQL. |
| Flutter | Desarrollo de la aplicación móvil. |
| Dart | Lenguaje de programación de Flutter. |
| Git | Control de versiones. |
| GitHub | Alojamiento y gestión de repositorios. |
### Tecnologías propuestas para Mi Vestidor
| Tecnología | Uso | Estado |
| MediaPipe | Seguimiento corporal. | Por validar. |
| Three.js | Representación visual de prendas en 3D. | Por validar. |
| WebGL | Renderizado gráfico en tiempo real. | Por validar. |
| getUserMedia (Web API) | Solicitar acceso a la cámara en navegadores. | Por validar. |
Estas tecnologías no se consideran implementadas. Su incorporación dependerá de las pruebas de compatibilidad y viabilidad técnica.
## 8. Arquitectura propuesta
**Estilo arquitectónico:** cliente-servidor.
**Motivo:** separar presentación, procesamiento y almacenamiento, facilitando el mantenimiento y la evolución del sistema.
**Componentes:**
- **Frontend web:** React, Vite y Material UI. Presenta las interfaces administrativas y el catálogo digital.
- **Backend:** Node.js y Express.js. Procesa solicitudes y ejecuta la lógica del negocio.
- **API REST:** permite la comunicación entre los clientes y el backend.
- **Base de datos:** PostgreSQL alojada en Neon.
- **Aplicación móvil:** proyecto independiente desarrollado con Flutter; su integración se documentará al revisar su repositorio.
- **Mi Vestidor:** funcionalidad propuesta para integrarse al catálogo mediante cámara, seguimiento corporal y representación visual de prendas.
## 9. Estructura de carpetas
```text
storemansion-1/
├── backend/
│   ├── scripts/
│   ├── sql/
│   ├── src/
│   ├── tests/
│   ├── .env
│   ├── .env.example
│   └── package.json
├── docs/
├── frontend/
│   ├── public/
│   ├── src/
│   ├── tests/
│   ├── .env
│   ├── .env.example
│   ├── package.json
│   └── vite.config.js
├── licenses/
├── scripts/
├── .gitignore
├── LICENSE
├── package.json
├── package-lock.json
├── README.md
└── THIRD_PARTY_NOTICES.md
```
**Nota:** estructura basada en los elementos identificados en VS Code; no representa necesariamente todos los archivos internos. La aplicación Flutter es un proyecto independiente, fuera de este repositorio.
## 10. Módulos del sistema
| Módulo | Responsabilidad | Requisitos |
| Roles | Administrar roles de usuario. | RF-01 |
| Permisos | Controlar los accesos por rol. | RF-02 |
| Usuarios | Administrar cuentas y roles. | RF-03 |
| Productos | Administrar productos. | RF-04 |
| Categorías | Clasificar productos. | RF-05 |
| Tallas | Administrar tallas. | RF-06 |
| Colores | Administrar colores. | RF-07 |
| Clientes | Administrar información de clientes. | RF-08 |
| Proveedores | Administrar proveedores. | RF-09 |
| Compras | Registrar compras y detalles. | RF-10 |
| Ventas | Registrar y consultar ventas. | RF-11 |
| Pedidos | Administrar pedidos de clientes. | RF-12 |
| Domicilios | Gestionar entregas asociadas a pedidos. | RF-13 |
| Catálogo digital | Consultar productos y variantes. | RF-14 |
| Mi Vestidor | Utilizar cámara, seguimiento corporal y visualización de prendas. | RF-15, RF-16 |
## 11. Entidades y datos principales
- **Usuarios y seguridad:** usuario, rol, permiso, rol_permiso, recuperacion_contraseña.
- **Productos y catálogo:** producto, categoria, color, talla, producto_variante, producto_imagen, favorito.
- **Compras y proveedores:** proveedor, compra, detalle_compra, recepcion_compra, detalle_recepcion, movimiento_saldo_proveedor.
- **Pedidos y ventas:** pedido, detalle_pedido, venta, detalle_venta, pedido_abonos.
- **Pagos y comprobantes:** pago, pago_compra, comprobante_pago, configuracion_abonos.
- **Domicilios y zonas:** domicilio, zona_envio, municipio_zona_envio.
- **Configuración y notificaciones:** configuracion_negocio, notificacion_correo.
Los nombres corresponden a las entidades identificadas en la especificación y deberán contrastarse con el modelo real de la base de datos antes de realizar modificaciones.
## 12. Gestión de estado
Los estados comerciales comprenden usuarios, compras, recepciones, ventas, pedidos, pagos, comprobantes, domicilios y configuraciones. Se gestionarán mediante la lógica del backend y se almacenarán en PostgreSQL cuando corresponda.
En Mi Vestidor se manejarán estados temporales:
- **Cámara:** inactiva, solicitando permiso, activa, detenida o con error.
- **Seguimiento corporal:** inicializando, activo, detenido o no disponible.
Los estados temporales se administrarán en la interfaz y cada módulo tendrá su propia gestión de estados.
## 13. Interfaz de usuario
**Tipo:** aplicación web administrativa, catálogo digital para clientes y aplicación móvil independiente.
**Pantallas principales:**
1. Inicio de sesión.
2. Panel administrativo según roles y permisos.
3. Gestión de productos, categorías, tallas, colores y variantes.
4. Gestión de compras y recepciones.
5. Gestión de proveedores.
6. Gestión de ventas.
7. Gestión de pedidos.
8. Gestión de domicilios.
9. Catálogo digital.
10. Detalle del producto.
11. Mi Vestidor.
Las interfaces deben contar con textos legibles, controles identificables, mensajes comprensibles y diseños adaptables a diferentes pantallas.
## 14. Navegación y flujo
**Flujo administrativo:**
1. El usuario ingresa con sus credenciales.
2. El sistema valida los datos y verifica roles y permisos.
3. Presenta las funcionalidades autorizadas.
4. El usuario selecciona un módulo y realiza una operación.
5. El sistema procesa la solicitud y presenta el resultado.
**Consulta de productos:**
1. El cliente ingresa al catálogo y explora categorías.
2. Selecciona un producto y consulta sus imágenes, información, precio y variantes.
3. Si es compatible, puede acceder a Mi Vestidor.
**Mi Vestidor:**
1. El cliente selecciona la prueba virtual.
2. El sistema informa sobre el uso de cámara y solicita autorización.
3. Si autoriza, inicializa la cámara y el seguimiento corporal.
4. Procesa la visualización de la prenda en tiempo real.
5. Al cerrar, detiene la cámara y el seguimiento y regresa al producto.
## 15. Persistencia de datos
- **Datos almacenados:** usuarios, roles, permisos, productos, categorías, tallas, colores, variantes, clientes, proveedores, compras, recepciones, ventas, pedidos, pagos, comprobantes y domicilios.
- **Ubicación:** PostgreSQL alojada en Neon.
- **Duración:** según las necesidades del negocio y las políticas de conservación aplicables.
- **Protección:** controlar accesos, proteger credenciales y evitar exponer información sensible.
**Mi Vestidor:** se propone procesar el video localmente durante la sesión autorizada. No se contempla almacenar permanentemente ni transmitir a servidores grabaciones de la cámara. Los datos temporales del seguimiento deberán eliminarse al finalizar la sesión. Esta estrategia deberá validarse técnicamente.
## 16. Reglas de negocio
- **RN-01:** cada usuario accede únicamente a las funcionalidades permitidas por sus roles y permisos.
- **RN-02:** los productos deben asociarse a sus categorías.
- **RN-03:** las tallas y colores deben asociarse a las variantes.
- **RN-04:** un producto puede tener diferentes variantes de talla y color.
- **RN-05:** las compras deben asociarse a un proveedor.
- **RN-06:** los detalles de compra identifican productos y cantidades.
- **RN-07:** las recepciones corresponden a compras registradas.
- **RN-08:** las ventas registran productos y cantidades.
- **RN-09:** los pedidos se asocian a clientes y productos.
- **RN-10:** los domicilios se asocian a pedidos.
- **RN-11:** los pagos registran método, monto y estado.
- **RN-12:** Mi Vestidor solo accede a la cámara con autorización.
- **RN-13:** el cliente puede cerrar Mi Vestidor en cualquier momento.
- **RN-14:** al cerrar Mi Vestidor se detienen la cámara y el seguimiento.
- **RN-15:** la prueba virtual no modifica los datos comerciales del producto.
- **RN-16:** la visualización no garantiza el ajuste físico real de la prenda.
Las reglas comerciales definitivas deberán contrastarse con las condiciones aprobadas por el negocio.
## 17. Restricciones negativas
El sistema NO debe:
- Permitir accesos sin los permisos correspondientes.
- Modificar la arquitectura o la base de datos sin autorización y revisión previa.
- Exponer credenciales, contraseñas, tokens o variables de entorno.
- Activar la cámara sin autorización ni mantenerla activa después del cierre.
- Almacenar permanentemente grabaciones de la cámara.
- Obligar al cliente a utilizar Mi Vestidor para consultar productos.
- Presentar una simulación estática como prueba virtual en tiempo real.
- Garantizar que la representación virtual corresponda exactamente al ajuste físico.
- Incorporar servicios o dependencias sin aprobación.
- Alterar funcionalidades existentes sin revisar sus dependencias.
## 18. Manejo de errores
| Situación | Comportamiento esperado |
| Credenciales incorrectas | Informar que los datos no son válidos. |
| Usuario sin permisos | Impedir la operación e informar acceso no autorizado. |
| Información incompleta | Indicar los campos pendientes. |
| Producto no disponible | Informar que el producto o variante no está disponible. |
| Error al guardar | Informar el error y no confirmar una operación no guardada. |
| Error de conexión | Informar que no fue posible comunicarse con el servidor. |
| Error al registrar un pago | Informar que la operación no pudo completarse. |
| Cámara no autorizada | Informar que se necesita permiso. |
| Cámara no disponible | Permitir continuar consultando el producto. |
| Error de seguimiento | Informar el problema y permitir reintentar o cerrar Mi Vestidor. |
| Dispositivo incompatible | Informar que la funcionalidad no está disponible. |
## 19. Criterios de aceptación
- **CA-01:** se pueden crear, consultar y actualizar roles.
- **CA-02:** se asignan permisos y se restringen accesos no autorizados.
- **CA-03:** se registran y consultan usuarios con su rol.
- **CA-04:** se registran y consultan productos con su información y categoría.
- **CA-05:** se administran categorías y sus asociaciones.
- **CA-06:** se administran tallas y colores para configurar variantes.
- **CA-07:** se registran y consultan clientes.
- **CA-08:** se registran y consultan proveedores.
- **CA-09:** se registran compras con proveedor y detalles.
- **CA-10:** se registran recepciones relacionadas con compras.
- **CA-11:** se registran y consultan ventas con sus detalles.
- **CA-12:** se registran, consultan y actualizan pedidos asociados a clientes.
- **CA-13:** se administran domicilios asociados a pedidos.
- **CA-14:** el catálogo permite consultar productos e imágenes.
- **CA-15:** Mi Vestidor solicita autorización antes de activar la cámara.
- **CA-16:** en dispositivos compatibles, permite seguimiento corporal y visualización de prendas en tiempo real.
- **CA-17:** al cerrar Mi Vestidor se detienen cámara y seguimiento.
- **CA-18:** si se deniega el permiso o el dispositivo no es compatible, el catálogo sigue disponible.
- **CA-19:** la prueba virtual no modifica datos comerciales ni garantiza el ajuste físico real.
Los criterios específicos de las historias de usuario deberán complementarse con la matriz oficial de aceptación. Los de Mi Vestidor se comprobarán mediante pruebas técnicas.
## 20. Casos de prueba
| ID | Requisito | Escenario | Resultado esperado |
| CP-01 | RF-01 | Crear un rol. | Queda registrado y consultable. |
| CP-02 | RF-02 | Asignar permisos. | Quedan asociados al rol. |
| CP-03 | RF-03 | Registrar usuario con rol. | Usuario registrado correctamente. |
| CP-04 | RF-04, RF-05 | Registrar producto y categoría. | Producto asociado a su categoría. |
| CP-05 | RF-06, RF-07 | Asociar tallas y colores. | Variantes relacionadas correctamente. |
| CP-06 | RF-08 | Registrar cliente. | Cliente registrado y consultable. |
| CP-07 | RF-09, RF-10 | Registrar compra con proveedor. | Compra registrada con detalles. |
| CP-08 | RF-10 | Registrar recepción. | Recepción relacionada con la compra. |
| CP-09 | RF-11 | Registrar venta. | Venta registrada con detalles. |
| CP-10 | RF-12 | Registrar pedido. | Pedido registrado y consultable. |
| CP-11 | RF-13 | Asociar domicilio a pedido. | Domicilio relacionado correctamente. |
| CP-12 | RF-14 | Consultar producto en catálogo. | Se presenta información e imágenes. |
| CP-13 | RF-15 | Autorizar cámara. | Se activa cámara y seguimiento en dispositivo compatible. |
| CP-14 | RF-15 | Denegar cámara. | Mi Vestidor no se activa y el catálogo sigue disponible. |
| CP-15 | RF-15 | Seleccionar una prenda. | Se visualiza en tiempo real si el procesamiento lo permite. |
| CP-16 | RF-16 | Cerrar Mi Vestidor. | Cámara y seguimiento se detienen. |
Los casos deberán ampliarse según la matriz oficial de pruebas y los requisitos aprobados.
## 21. Instrucciones para la IA
1. Leer `CONSTITUTION.md` y `PROJECT_SPEC.md` antes de modificar el proyecto.
2. Respetar alcance, tecnologías y decisiones aprobadas.
3. Inspeccionar la estructura real antes de crear o modificar archivos.
4. No inventar funcionalidades, dependencias, tablas, columnas ni endpoints.
5. No leer ni modificar `.env`, credenciales, tokens o configuraciones sensibles.
6. No modificar backend ni base de datos sin autorización.
7. Desarrollar ordenadamente las tareas definidas en `TASKS.md`.
8. Explicar los archivos modificados, los cambios y sus motivos.
9. Relacionar cada cambio con sus requisitos y explicar su implementación.
10. Ejecutar las pruebas disponibles y diferenciar las realizadas de las pendientes.
11. Informar limitaciones técnicas encontradas.
12. Consultar antes de cambiar la arquitectura o contradecir los documentos.
13. No asumir que Flutter está dentro de `storemansion-1`.
14. Mantener la compatibilidad con las funcionalidades existentes.
## 22. Orden recomendado de implementación
1. Revisar repositorios, tecnologías y arquitectura.
2. Revisar la conexión con Neon y el modelo real de datos, sin modificarlo.
3. Identificar componentes reutilizables del catálogo.
4. Revisar productos, variantes, tallas, colores e imágenes.
5. Revisar el detalle del producto y la integración de Mi Vestidor.
6. Evaluar cámara, seguimiento corporal y representación visual.
7. Desarrollar un prototipo funcional de Mi Vestidor.
8. Probarlo en los dispositivos objetivo.
9. Integrarlo si los resultados técnicos son satisfactorios.
10. Ejecutar pruebas de compatibilidad, rendimiento, privacidad y funcionamiento.
11. Documentar los cambios y las limitaciones.
## 23. Resultado esperado
Obtener un sistema de información que centralice la gestión comercial y administrativa de STORE LA MANSIÓN mediante una aplicación web, backend y base de datos PostgreSQL. Permitirá gestionar usuarios, roles, permisos, productos, categorías, variantes, clientes, proveedores, compras, recepciones, ventas, pedidos, pagos y domicilios, según el alcance aprobado.
También ofrecerá un catálogo digital y Mi Vestidor como funcionalidad de prueba virtual con seguimiento corporal y procesamiento en tiempo real, sujeto a validación técnica.
La aplicación móvil será un proyecto independiente y su integración se verificará al revisar su repositorio. La falta de cámara o compatibilidad no debe impedir la consulta normal del catálogo.
## 24. Definición de terminado
- [ ] Los requisitos funcionales aprobados están implementados.
- [ ] Los requisitos no funcionales han sido comprobados.
- [ ] Se respetan las restricciones de `CONSTITUTION.md`.
- [ ] Se verificaron los criterios de aceptación.
- [ ] Los casos de prueba están documentados y ejecutados según corresponda.
- [ ] Se registraron errores y limitaciones conocidas.
- [ ] Se documentaron las modificaciones de código.
- [ ] La integración no afecta las funcionalidades existentes.
- [ ] Mi Vestidor respeta la privacidad y autorización de cámara.
- [ ] La cámara se detiene al cerrar Mi Vestidor.
- [ ] La integración móvil, si forma parte del alcance aprobado, ha sido verificada.
- [ ] Código y documentación están disponibles en sus repositorios correspondientes.
## 25. Registro de cambios
| Versión | Fecha | Modificación | Responsable |
| 1.0 | 2026-11-29 | Elaboración y actualización de la especificación, incluyendo estructura del repositorio, base de datos identificada en Neon y Mi Vestidor como funcionalidad propuesta. | Equipo de desarrollo |