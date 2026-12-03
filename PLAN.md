# PLAN.md — STORE LA MANSIÓN

> **Etapa SDD:** 4. Planificación  
> **Propósito:** explicar cómo se implementarán los requisitos aprobados para STORE LA MANSIÓN.

| Campo | Valor |
|---|---|
| Proyecto | STORE LA MANSIÓN — Sistema de gestión comercial y Mi Vestidor |
| Versión | 1.0 |
| Responsable | Equipo de desarrollo — SENA, ficha 3256538 |
| Fecha | 2026-12-01 |
| Estado | Borrador |

## 1. Objetivo del plan
Definir la estrategia técnica, la arquitectura, la organización de los componentes y las fases necesarias para implementar STORE LA MANSIÓN.
El proyecto contempla un sistema de gestión comercial compuesto por un sistema web administrativo, un catálogo digital para clientes y una aplicación móvil desarrollada en Flutter. También incluye Mi Vestidor, una funcionalidad de prueba virtual de prendas que permitirá visualizar productos mediante la cámara y seguimiento corporal en tiempo real, sujeta a la compatibilidad técnica de los dispositivos.
La implementación se realizará de forma incremental, respetando los requisitos funcionales, no funcionales, las reglas de negocio y las restricciones establecidas en `CONSTITUTION.md` y `PROJECT_SPEC.md`.

## 2. Documentos de referencia
- `CONSTITUTION.md` — documento de principios, reglas y restricciones del proyecto, versión vigente.
- `PROJECT_SPEC.md` — documento de requisitos, funcionalidades, reglas de negocio y criterios de aceptación, versión vigente.
- `TASKS.md` — organización y seguimiento de las tareas de implementación.
- Documentación oficial de las tecnologías utilizadas y de las dependencias aprobadas.
- Decisiones técnicas que sean revisadas y aprobadas durante el desarrollo.

## 3. Tecnologías y dependencias
nología | Uso | Justificación |
| JavaScript | Lenguaje del frontend web y backend. | Permite desarrollar los componentes web y los servicios del servidor. |
| React | Construcción de interfaces web. | Facilita la creación de componentes reutilizables y vistas dinámicas. |
| Vite | Herramienta de desarrollo y construcción del frontend. | Permite ejecutar y compilar la aplicación web. |
| Material UI (MUI) | Componentes visuales de la interfaz web. | Facilita la construcción de interfaces consistentes y reutilizables. |
| Node.js | Entorno de ejecución del backend. | Permite ejecutar la lógica del servidor con JavaScript. |
| Express | Construcción de la API REST. | Permite definir rutas, controladores y comunicación entre los clientes y el servidor. |
| PostgreSQL | Base de datos relacional. | Permite almacenar y relacionar la información comercial. |
| Neon | Servicio de alojamiento de PostgreSQL. | Proporciona la base de datos utilizada por el sistema. |
| Flutter | Desarrollo de la aplicación móvil. | Permite construir la aplicación móvil con una estructura independiente. |
| Dart | Lenguaje de programación de Flutter. | Permite desarrollar la lógica y las interfaces de la aplicación móvil. |
| Git | Control de versiones. | Permite registrar y controlar los cambios del código. |
| GitHub | Alojamiento de repositorios. | Facilita la colaboración y la integración de cambios. |
| MediaPipe | Propuesta para seguimiento corporal. | Puede proporcionar información sobre puntos y movimientos del cuerpo para Mi Vestidor. Su uso debe validarse técnicamente. |
| Three.js | Propuesta para representación visual. | Puede apoyar la representación de elementos tridimensionales en el navegador. |
| WebGL | Tecnología gráfica web. | Puede utilizarse para la representación acelerada de elementos visuales. |
| getUserMedia | Acceso a la cámara desde el navegador. | Permite solicitar autorización y obtener el flujo de cámara del usuario. |

**Dependencias adicionales:**
- Paquetes y bibliotecas ya presentes en los archivos de dependencias del frontend y backend.
- Paquetes del proyecto Flutter definidos en su archivo `pubspec.yaml`.
- Dependencias adicionales para Mi Vestidor, únicamente después de comprobar su compatibilidad y aprobar su incorporación.
- Herramientas de ejecución, compilación y pruebas necesarias para cada componente.

**Versiones:** se conservarán las versiones instaladas y registradas en los archivos de dependencias de cada proyecto. Las versiones de nuevas dependencias deberán verificarse antes de incorporarse.

**Justificación general:** se utilizan tecnologías compatibles con la estructura existente y con los objetivos del proyecto. Las herramientas propuestas para Mi Vestidor no se consideran implementadas hasta que se compruebe su viabilidad y se integren correctamente.

## 4. Arquitectura técnica
- **Arquitectura:** cliente-servidor, organizada por capas y con comunicación mediante API REST.
- **Justificación:** permite separar las responsabilidades de las interfaces, la lógica de negocio y el almacenamiento de datos. También permite que el sistema web y la aplicación móvil utilicen los mismos servicios del backend.
- **Componentes:**
  1. **Frontend web:** contiene la interfaz administrativa y las vistas del catálogo digital para clientes.
  2. **Backend:** contiene la lógica de negocio, validaciones, controladores, rutas y servicios de la API REST.
  3. **Base de datos:** PostgreSQL alojado en Neon, utilizado para persistir la información.
  4. **Aplicación móvil:** proyecto Flutter independiente que consume los servicios del backend.
  5. **Mi Vestidor:** funcionalidad del entorno web que utiliza la cámara y los recursos de seguimiento y representación visual que se validen.
- **Comunicación entre componentes:**
  - El frontend web realiza solicitudes HTTP a la API REST.
  - La aplicación móvil realiza solicitudes HTTP a la misma API.
  - El backend valida las solicitudes, ejecuta la lógica de negocio y consulta o modifica PostgreSQL.
  - El backend devuelve respuestas a los clientes.
  - Los clientes no se conectan directamente a la base de datos.

La aplicación web y el backend se encuentran dentro del mismo repositorio principal, pero organizados en carpetas independientes. La aplicación Flutter se mantiene en un proyecto y repositorio separado.

## 5. Estructura de carpetas
### Repositorio principal: aplicación web y backend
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
│   ├── dist/
│   ├── node_modules/
│   ├── public/
│   ├── src/
│   ├── tests/
│   ├── .env
│   ├── .env.example
│   ├── eslint.config.js
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js
├── licenses/
├── scripts/
├── node_modules/
├── .gitignore
├── LICENSE
├── package.json
├── package-lock.json
├── README.md
└── THIRD_PARTY_NOTICES.md
```
Esta estructura representa la organización identificada del repositorio principal. Puede contener otros archivos o directorios y deberá mantenerse de acuerdo con su estado real.

### Aplicación móvil
La aplicación Flutter se desarrolla en un repositorio independiente del repositorio principal. Su estructura interna se documentará después de revisar el proyecto móvil.

**Consideraciones:**
- `frontend/` contiene la aplicación web.
- `backend/` contiene los servicios y la lógica del servidor.
- `docs/` contiene documentación del proyecto.
- `tests/` contiene pruebas dentro de los componentes correspondientes.
- Los archivos `.env` contienen configuraciones sensibles y no deben exponerse ni incluirse en la documentación.
- `dist/` y `node_modules/` corresponden a artefactos de construcción y dependencias; no representan módulos funcionales del sistema.
- La aplicación móvil no debe incorporarse dentro de `storemansion-1/`.

## 6. Módulos y responsabilidades
### Módulo 1 — Roles

- **Responsabilidad:** administrar los roles disponibles en el sistema.
- **Entradas:** información y datos de los roles.
- **Procesamiento:** registrar, consultar y actualizar roles.
- **Salidas:** roles disponibles para asignación y control de acceso.
- **Requisitos relacionados:** RF-01.

### Módulo 2 — Permisos
- **Responsabilidad:** administrar los permisos asociados a los roles.
- **Entradas:** roles y permisos definidos.
- **Procesamiento:** asignar, consultar y administrar permisos por rol.
- **Salidas:** configuración de acceso según los permisos establecidos.
- **Requisitos relacionados:** RF-02.

### Módulo 3 — Usuarios
- **Responsabilidad:** administrar las cuentas de los usuarios del sistema.
- **Entradas:** datos personales, credenciales y rol.
- **Procesamiento:** registrar, consultar y actualizar usuarios, validando sus datos y asociación con roles.
- **Salidas:** información de usuarios y cuentas administradas.
- **Requisitos relacionados:** RF-03.

### Módulo 4 — Productos
- **Responsabilidad:** administrar los productos comercializados.
- **Entradas:** nombre, precio, categoría, imágenes y características correspondientes.
- **Procesamiento:** registrar, consultar y actualizar productos y sus relaciones.
- **Salidas:** información de productos para la administración y el catálogo.
- **Requisitos relacionados:** RF-04.

### Módulo 5 — Categorías
- **Responsabilidad:** organizar los productos mediante categorías.
- **Entradas:** información de las categorías.
- **Procesamiento:** registrar, consultar y administrar categorías y sus relaciones con productos.
- **Salidas:** categorías disponibles para organizar y consultar productos.
- **Requisitos relacionados:** RF-05.

### Módulo 6 — Tallas
- **Responsabilidad:** administrar las tallas asociadas a los productos.
- **Entradas:** información de tallas y relaciones con productos.
- **Procesamiento:** registrar y administrar las tallas disponibles.
- **Salidas:** tallas asociadas a las variantes correspondientes.
- **Requisitos relacionados:** RF-06.

### Módulo 7 — Colores
- **Responsabilidad:** administrar los colores de los productos.
- **Entradas:** información de colores e imágenes relacionadas.
- **Procesamiento:** registrar y administrar los colores y sus relaciones con las variantes.
- **Salidas:** colores disponibles para la selección y visualización de productos.
- **Requisitos relacionados:** RF-07.

### Módulo 8 — Clientes
- **Responsabilidad:** administrar la información de los clientes.
- **Entradas:** datos de identificación y contacto definidos en la especificación.
- **Procesamiento:** registrar, consultar y actualizar clientes.
- **Salidas:** información de clientes disponible para los procesos comerciales.
- **Requisitos relacionados:** RF-08.

### Módulo 9 — Proveedores
- **Responsabilidad:** administrar la información de los proveedores.
- **Entradas:** datos de identificación y contacto.
- **Procesamiento:** registrar, consultar y actualizar proveedores.
- **Salidas:** proveedores disponibles para asociarlos con las compras.
- **Requisitos relacionados:** RF-09.

### Módulo 10 — Compras
- **Responsabilidad:** administrar las compras realizadas a los proveedores.
- **Entradas:** proveedor, productos, cantidades y precios.
- **Procesamiento:** registrar compras, detalles y recepciones según las reglas establecidas.
- **Salidas:** información de compras, recepciones y movimientos relacionados.
- **Requisitos relacionados:** RF-10.

### Módulo 11 — Ventas
- **Responsabilidad:** registrar y consultar las ventas del negocio.
- **Entradas:** información de los productos, cantidades y datos de la operación.
- **Procesamiento:** validar y registrar ventas y sus detalles.
- **Salidas:** registros de ventas y su información relacionada.
- **Requisitos relacionados:** RF-11.

### Módulo 12 — Pedidos
- **Responsabilidad:** administrar los pedidos de los clientes y su información comercial.
- **Entradas:** cliente, productos, cantidades, detalles y datos relacionados con el pedido.
- **Procesamiento:** registrar y consultar pedidos, administrar sus estados y gestionar los abonos asociados.
- **Salidas:** pedidos y detalles con su información de seguimiento y pago.
- **Requisitos relacionados:** RF-12.

### Módulo 13 — Domicilios
- **Responsabilidad:** administrar las entregas relacionadas con los pedidos.
- **Entradas:** pedido, información de envío, zona y municipio correspondientes.
- **Procesamiento:** registrar y consultar domicilios y gestionar su información según las reglas de negocio.
- **Salidas:** información y estado de los domicilios asociados a los pedidos.
- **Requisitos relacionados:** RF-13.

### Módulo 14 — Catálogo digital
- **Responsabilidad:** permitir que los clientes consulten los productos disponibles.
- **Entradas:** productos, categorías, imágenes y características proporcionadas por el backend.
- **Procesamiento:** organizar y presentar la información de los productos.
- **Salidas:** catálogo navegable y visualización de los productos.
- **Requisitos relacionados:** RF-14.

### Módulo 15 — Mi Vestidor
- **Responsabilidad:** ofrecer una experiencia de prueba virtual de prendas mediante la cámara y el seguimiento corporal en tiempo real.
- **Entradas:** autorización de cámara, flujo de video y datos visuales de las prendas.
- **Procesamiento:** obtener el flujo de cámara, realizar el seguimiento corporal y representar visualmente la prenda mediante las tecnologías que se validen.
- **Salidas:** visualización virtual de prendas en los dispositivos compatibles.
- **Requisitos relacionados:** RF-15, RF-16.

**Consideraciones generales de los módulos:**
- Los módulos se comunicarán con el backend mediante los servicios y rutas correspondientes.
- Las validaciones de negocio deberán realizarse en el backend, además de las validaciones de interfaz que correspondan.
- Los abonos forman parte de la gestión de pedidos y pagos; no constituyen un módulo independiente.
- Las entidades de datos identificadas en `PROJECT_SPEC.md` deberán cotejarse con la base de datos existente antes de realizar cambios.
- Mi Vestidor no debe modificar precios, existencias ni otros datos comerciales como consecuencia de una prueba virtual.

## 7. Flujo técnico

El funcionamiento general del sistema seguirá este flujo:
1. **Recepción de entrada:** el usuario interactúa con el frontend web o la aplicación móvil.
2. **Validación inicial:** el cliente verifica los datos requeridos para enviar una solicitud.
3. **Comunicación:** el cliente envía una petición HTTP a la API REST.
4. **Procesamiento:** el backend recibe la solicitud, valida permisos y reglas de negocio, y ejecuta la operación correspondiente.
5. **Persistencia:** cuando la operación requiere consultar o almacenar información, el backend se comunica con PostgreSQL.
6. **Respuesta:** el backend devuelve el resultado al cliente.
7. **Presentación:** el frontend web o la aplicación móvil muestra la información o el resultado de la operación.

**Flujo de Mi Vestidor:**
1. El cliente selecciona la opción de Mi Vestidor.
2. El sistema solicita autorización para utilizar la cámara.
3. Si el usuario autoriza y el dispositivo es compatible, se activa la cámara.
4. Se procesa el flujo visual para realizar el seguimiento corporal.
5. Se representa la prenda seleccionada mediante los recursos gráficos disponibles.
6. Se muestra la visualización en tiempo real.
7. Cuando el usuario cierra la funcionalidad, se detienen la cámara y el seguimiento corporal.

La prueba virtual es una representación visual y no garantiza que una prenda tenga un ajuste físico exacto. La cámara no debe mantenerse activa después del cierre de la funcionalidad.

## 8. Diseño de datos
| Grupo de datos | Entidades principales | Origen | Destino |
| Acceso y usuarios | usuario, rol, permiso, rol_permiso, recuperacion_contraseña | Formularios administrativos y procesos de acceso | PostgreSQL |
| Productos | producto, categoria, color, talla, producto_variante, producto_imagen, favorito | Administración de productos y consultas del catálogo | PostgreSQL |
| Proveedores y compras | proveedor, compra, detalle_compra, recepcion_compra, detalle_recepcion, movimiento_saldo_proveedor | Procesos de compras y recepción | PostgreSQL |
| Clientes y operaciones | pedido, detalle_pedido, venta, detalle_venta, pedido_abonos | Procesos comerciales y administrativos | PostgreSQL |
| Pagos | pago, pago_compra, comprobante_pago, configuracion_abonos | Procesos de pagos y configuración | PostgreSQL |
| Domicilios | domicilio, zona_envio, municipio_zona_envio | Gestión de entregas | PostgreSQL |
| Configuración y comunicación | configuracion_negocio, notificacion_correo | Configuración del negocio y notificaciones definidas | PostgreSQL |

**Persistencia:** PostgreSQL alojado en Neon. La conexión se realiza exclusivamente desde el backend.
**Validaciones:**
- Campos obligatorios y formatos de los datos.
- Relaciones entre entidades.
- Integridad de productos, categorías, tallas, colores y variantes.
- Cantidades, precios y valores de las operaciones.
- Asociación de pedidos con clientes y detalles.
- Validación de pagos, abonos y estados según las reglas de negocio.
- Permisos de acceso a las operaciones.
- Consistencia de las compras y recepciones.
- Validación de datos antes de almacenarlos.
Las entidades anteriores corresponden al modelo conceptual identificado en `PROJECT_SPEC.md`. Sus tipos, relaciones y restricciones físicas deberán verificarse frente al esquema real de PostgreSQL antes de implementar modificaciones.

## 9. Diseño de interfaz
- **Tipo:** aplicación web administrativa y catálogo digital, junto con aplicación móvil independiente.
- **Tecnologías:** React, Vite y Material UI para la web; Flutter y Dart para la aplicación móvil.
- **Estilo visual:** interfaz en español, organizada, consistente, intuitiva y adaptable a los dispositivos compatibles.

**Pantallas y áreas principales:**
- Acceso al sistema.
- Administración de roles, permisos y usuarios.
- Administración de productos, categorías, tallas y colores.
- Administración de clientes y proveedores.
- Gestión de compras y recepciones.
- Gestión de ventas.
- Gestión de pedidos y pagos.
- Gestión de domicilios.
- Catálogo digital para clientes.
- Detalle y visualización de productos.
- Mi Vestidor.
- Pantallas y flujos definidos para la aplicación móvil.

**Controles principales:**
- Formularios de registro y edición.
- Campos de búsqueda y filtros.
- Tablas y listados.
- Selectores de opciones.
- Botones de acciones.
- Controles de navegación.
- Mensajes de validación, confirmación y error.

**Interacciones:**
- Consultar y administrar información según los permisos.
- Registrar y actualizar datos.
- Navegar entre módulos.
- Consultar productos en el catálogo.
- Acceder a Mi Vestidor y autorizar el uso de la cámara.
- Cerrar Mi Vestidor y detener los recursos de cámara y seguimiento.

Las interfaces deberán mantener consistencia visual, claridad en los mensajes y adaptabilidad. Las operaciones disponibles dependerán de los permisos y funcionalidades definidos en la especificación.

## 10. Fases de implementación
### Fase 1 — Preparación y revisión
- **Objetivo:** comprender el estado actual de los proyectos y preparar el entorno de trabajo.
- **Actividades:**
  - Revisar Constitución, especificación y planificación.
  - Inspeccionar el repositorio principal.
  - Revisar las estructuras de frontend y backend.
  - Inspeccionar por separado la aplicación Flutter.
  - Verificar las dependencias y herramientas.
  - Revisar la estructura de PostgreSQL y las entidades existentes.
- **Entregable:** diagnóstico técnico y entorno preparado.

### Fase 2 — Desarrollo del backend y núcleo de datos
- **Objetivo:** implementar o completar los servicios y procesos principales del sistema.
- **Actividades:**
  - Revisar y completar las entidades y relaciones de datos.
  - Implementar o completar roles, permisos y usuarios.
  - Implementar productos, categorías, tallas y colores.
  - Implementar clientes y proveedores.
  - Implementar compras y recepciones.
  - Implementar ventas.
  - Implementar pedidos, pagos y abonos.
  - Implementar domicilios.
  - Validar rutas, controladores, servicios y reglas de negocio.
- **Entregable:** backend y servicios de la API REST funcionales según los requisitos.

### Fase 3 — Desarrollo del frontend web
- **Objetivo:** implementar o completar las interfaces administrativas y el catálogo digital.
- **Actividades:**
  - Revisar la estructura y los componentes existentes.
  - Completar las interfaces administrativas.
  - Conectar las pantallas con los servicios del backend.
  - Implementar validaciones y mensajes.
  - Completar el catálogo digital.
  - Implementar la navegación y visualización de productos.
  - Verificar la adaptabilidad de las interfaces.
- **Entregable:** aplicación web conectada al backend y con las funcionalidades especificadas.

### Fase 4 — Aplicación móvil
- **Objetivo:** revisar, completar e integrar el proyecto Flutter independiente.
- **Actividades:**
  - Inspeccionar la estructura actual de Flutter.
  - Identificar funcionalidades existentes y pendientes.
  - Configurar o verificar la comunicación con la API REST.
  - Implementar las funcionalidades móviles definidas en la especificación.
  - Probar navegación, datos y respuestas del servidor.
- **Entregable:** aplicación móvil integrada con los servicios del sistema, de acuerdo con su alcance.

### Fase 5 — Mi Vestidor
- **Objetivo:** desarrollar y validar la funcionalidad de prueba virtual.
- **Actividades:**
  - Investigar y validar las tecnologías de seguimiento y representación visual.
  - Comprobar compatibilidad de navegador y dispositivo.
  - Implementar la solicitud de permiso de cámara.
  - Obtener el flujo de video autorizado.
  - Integrar el seguimiento corporal.
  - Preparar la representación visual de las prendas.
  - Validar la visualización en tiempo real.
  - Implementar el cierre y la detención de la cámara y el seguimiento.
  - Comprobar las reglas de privacidad y las limitaciones de la experiencia.
- **Entregable:** funcionalidad Mi Vestidor operativa en los dispositivos compatibles, dentro de las capacidades técnicamente validadas.

### Fase 6 — Integración y pruebas generales
- **Objetivo:** comprobar el funcionamiento conjunto del sistema y el cumplimiento de los requisitos.
- **Actividades:**
  - Verificar la comunicación de los clientes con el backend.
  - Ejecutar pruebas unitarias, de integración y funcionales.
  - Validar los criterios de aceptación.
  - Probar escenarios normales y de error.
  - Revisar seguridad, integridad y compatibilidad.
  - Corregir defectos y repetir las pruebas afectadas.
- **Entregable:** sistema integrado y resultados de pruebas documentados.

### Fase 7 — Despliegue y documentación final
- **Objetivo:** preparar los componentes y documentos para su entrega.
- **Actividades:**
  - Revisar la configuración de despliegue.
  - Verificar las variables de entorno sin exponer credenciales.
  - Comprobar el funcionamiento de los componentes desplegados.
  - Actualizar el README y la documentación técnica.
  - Organizar evidencias y resultados.
  - Preparar la demostración final.
- **Entregable:** proyecto documentado, organizado y preparado para su presentación y entrega.

## 11. Estrategia de pruebas
Las pruebas permitirán verificar que las funcionalidades cumplen los requisitos, reglas de negocio y criterios de aceptación definidos en `PROJECT_SPEC.md`.
- **Unitarias:** comprobar funciones, validaciones, servicios y operaciones individuales del backend y de los componentes que dispongan de pruebas.
- **Integración:** verificar la comunicación entre frontend web, backend, PostgreSQL y aplicación móvil.
- **Funcionales:** comprobar los recorridos de usuario de cada módulo.
- **Errores:** probar entradas inválidas, falta de permisos, errores de conexión y respuestas inesperadas.
- **Compatibilidad:** comprobar el comportamiento en los dispositivos y navegadores objetivo.
- **Privacidad:** verificar la autorización y el cierre de la cámara en Mi Vestidor.

| Requisito | Prueba | Evidencia |
| RF-01 y RF-02 | Crear roles y asignar permisos. | Registro de pruebas de acceso. |
| RF-03 | Registrar, consultar y actualizar usuarios. | Capturas y resultados de pruebas. |
| RF-04 a RF-07 | Administrar productos, categorías, tallas y colores. | Pruebas de operaciones y relaciones. |
| RF-08 y RF-09 | Registrar y consultar clientes y proveedores. | Resultados de pruebas funcionales. |
| RF-10 | Registrar compras y comprobar recepciones. | Registros de compras y recepciones. |
| RF-11 | Registrar y consultar ventas. | Pruebas de ventas. |
| RF-12 | Registrar pedidos y verificar pagos y abonos. | Pruebas del proceso de pedidos. |
| RF-13 | Registrar y consultar domicilios. | Pruebas de domicilios. |
| RF-14 | Consultar y navegar por el catálogo digital. | Capturas y pruebas de navegación. |
| RF-15 | Autorizar cámara y visualizar prendas con seguimiento corporal. | Demostración en dispositivo compatible. |
| RF-16 | Cerrar Mi Vestidor y comprobar que se detienen la cámara y el seguimiento. | Prueba de cierre y liberación de recursos. |

## 12. Seguridad y errores
**Riesgos y aspectos de seguridad:**
- Acceso no autorizado a módulos y operaciones.
- Exposición de credenciales o variables de entorno.
- Envío de datos inválidos a la API.
- Pérdida de comunicación con el backend o la base de datos.
- Alteración inconsistente de información comercial.
- Uso de la cámara sin autorización.
- Continuidad del flujo de cámara después de cerrar Mi Vestidor.

**Validaciones:**
- Validar los datos recibidos en el backend.
- Verificar los permisos antes de ejecutar operaciones protegidas.
- Mantener las credenciales fuera del código fuente y de la documentación pública.
- Validar relaciones y restricciones de integridad.
- Verificar los estados y valores de las operaciones comerciales.
- Solicitar autorización antes de acceder a la cámara.
- Detener la cámara y el seguimiento al cerrar Mi Vestidor.

**Respuesta ante fallos:**9
- Mostrar mensajes comprensibles al usuario.
- Registrar errores técnicos sin exponer credenciales ni información sensible.
- Evitar guardar datos cuando una operación no cumpla las validaciones.
- Controlar los errores de conexión y las respuestas de la API.
- Informar cuando un dispositivo o navegador no sea compatible con Mi Vestidor.
- No garantizar el ajuste físico real de las prendas mediante la prueba virtual.

## 13. Riesgos técnicos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Diferencias entre la estructura real de la base de datos y las entidades especificadas. | Alto | Revisar las tablas y relaciones antes de realizar modificaciones. |
| Errores de comunicación entre frontend y backend. | Alto | Validar rutas, solicitudes, respuestas y manejo de errores. |
| Incompatibilidad entre versiones de dependencias. | Medio | Verificar versiones y probar los cambios antes de integrarlos. |
| Diferencias entre la aplicación móvil y los servicios disponibles. | Alto | Inspeccionar Flutter y validar cada integración con la API. |
| Limitaciones de rendimiento o compatibilidad en Mi Vestidor. | Alto | Realizar pruebas técnicas en diferentes dispositivos y navegadores. |
| Dificultad para representar prendas sobre el cuerpo en tiempo real. | Alto | Validar el seguimiento corporal y la representación gráfica mediante pruebas de viabilidad. |
| Exposición de información sensible. | Alto | Proteger variables de entorno y aplicar controles de acceso. |
| Errores al integrar cambios de varios desarrolladores. | Medio | Trabajar con ramas, revisiones y pruebas antes de integrar. |
| Fallos de conexión con la base de datos o servicios desplegados. | Alto | Verificar configuraciones y manejo de errores de conexión. |

## 14. Control de versiones
- **Repositorio principal:** `https://github.com/estefany2239/StorelaMansion`
- **Aplicación móvil:** repositorio independiente, cuya URL deberá registrarse después de su verificación.
- **Rama principal:** `main`.
- **Ramas de trabajo:** se utilizarán ramas independientes para desarrollar funcionalidades y corregir errores.
- **Estrategia de integración:** revisar los cambios antes de integrarlos en las ramas compartidas y comprobar que no afecten las funcionalidades existentes.
- **Reglas para commits y revisiones:**
  - Utilizar mensajes que describan claramente los cambios.
  - Evitar incluir archivos sensibles o credenciales.
  - Revisar los cambios antes de realizar un commit.
  - Ejecutar las pruebas relacionadas antes de integrar modificaciones.
  - Mantener separados los cambios del frontend, backend y aplicación móvil cuando corresponda.
  - Documentar las decisiones que afecten la arquitectura o los requisitos.

## 15. Criterios para iniciar la implementación
- [x] Constitución del proyecto elaborada como documento de referencia.
- [x] Especificación del proyecto elaborada como documento de requisitos.
- [x] Estructura general del repositorio web y backend identificada.
- [x] Separación de la aplicación móvil establecida.
- [ ] Constitución y especificación revisadas y aprobadas por el equipo.
- [ ] Preguntas críticas de clarificación resueltas.
- [ ] Arquitectura y dependencias verificadas.
- [ ] Responsabilidades de los módulos definidas.
- [ ] Estrategia de pruebas preparada.
- [ ] Estructura real de la aplicación móvil inspeccionada.

## 16. Decisiones técnicas
| Fecha | Decisión | Justificación | Responsable |
| 2026-12-01 | Mantener frontend web y backend en el mismo repositorio, separados en sus carpetas. | Respetar la estructura existente y separar responsabilidades. | Equipo de desarrollo |
| 2026-12-01 | Mantener Flutter como proyecto independiente. | La aplicación móvil tiene su propia estructura y ciclo de desarrollo. | Equipo de desarrollo |
| 2026-12-01 | Utilizar una API REST como medio de comunicación entre clientes y backend. | Permite que la web y la aplicación móvil consuman los mismos servicios. | Equipo de desarrollo |
| 2026-12-01 | Mantener PostgreSQL como base de datos y centralizar su acceso en el backend. | Proteger el acceso a los datos y conservar la arquitectura cliente-servidor. | Equipo de desarrollo |
| 2026-12-01 | Gestionar los abonos dentro de pedidos y pagos. | Los abonos son parte del proceso comercial y no un módulo independiente. | Equipo de desarrollo |
| 2026-12-01 | Validar técnicamente las tecnologías propuestas para Mi Vestidor antes de incorporarlas. | Evitar asumir compatibilidad o capacidades que todavía deben comprobarse. | Equipo de desarrollo |
| 2026-12-01 | Detener la cámara y el seguimiento al cerrar Mi Vestidor. | Respetar los requisitos de privacidad y uso de recursos. | Equipo de desarrollo |

## 17. Resultado esperado
Al finalizar la implementación se espera contar con STORE LA MANSIÓN como un sistema integrado de gestión comercial compuesto por:
- Una aplicación web administrativa para gestionar los módulos y operaciones definidos.
- Un catálogo digital que permita a los clientes consultar los productos.
- Un backend organizado que exponga los servicios mediante una API REST.
- Una base de datos PostgreSQL que almacene la información del sistema.
- Una aplicación móvil Flutter independiente que se comunique con el backend.
- Una funcionalidad Mi Vestidor que permita visualizar virtualmente prendas mediante cámara y seguimiento corporal en tiempo real en los dispositivos compatibles.
- Pruebas que permitan verificar los requisitos funcionales y no funcionales.
- Documentación técnica y evidencias del desarrollo.
