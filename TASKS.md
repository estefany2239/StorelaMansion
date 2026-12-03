# TASKS.md — STORE LA MANSIÓN
> **Etapa SDD:** planificación de tareas e implementación  
> **Propósito:** dividir el desarrollo de STORE LA MANSIÓN en tareas pequeñas, ordenadas y verificables.

| Campo | Valor |
| Proyecto | STORE LA MANSIÓN — Sistema de gestión comercial y Mi Vestidor |
| Versión | 1.0 |
| Responsable | Equipo de desarrollo — SENA, ficha 3256538 |
| Fecha | 2026-12-01 |

## 1. Objetivo
Organizar las actividades necesarias para implementar, integrar, probar y documentar STORE LA MANSIÓN, tomando como referencia los requisitos aprobados en `CONSTITUTION.md` y `PROJECT_SPEC.md`, y la estrategia técnica definida en `PLAN.md`.
Las tareas abarcan el sistema web administrativo, el catálogo digital para clientes, la aplicación móvil desarrollada en Flutter y la funcionalidad Mi Vestidor. Cada actividad tendrá dependencias, criterios de finalización y evidencias que permitan verificar su cumplimiento.

## 2. Reglas de ejecución
1. Leer y respetar `CONSTITUTION.md`, `PROJECT_SPEC.md` y `PLAN.md`.
2. Seguir el orden y las dependencias entre tareas.
3. Implementar una tarea verificable a la vez.
4. No agregar funcionalidades que no estén especificadas o aprobadas.
5. Respetar la arquitectura existente y las estructuras independientes de los proyectos.
6. No modificar archivos de configuración sensibles ni exponer credenciales.
7. Ejecutar y registrar las pruebas correspondientes.
8. Marcar una tarea como completada únicamente cuando cumpla su criterio y tenga evidencia.
9. Documentar los errores encontrados y las decisiones técnicas relevantes.
10. Verificar que los cambios no afecten funcionalidades existentes.

## 3. Estados
- **Pendiente:** aún no iniciada.
- **En progreso:** en desarrollo.
- **Bloqueada:** no puede continuar por una dependencia o inconveniente.
- **En revisión:** requiere validación.
- **Completada:** cumple el criterio de finalización y tiene evidencia.

## 4. Fase 1 — Preparación
### T01 — Revisión de documentos y requisitos
- **Objetivo:** comprender el alcance, las reglas y los requisitos del proyecto antes de realizar cambios.
- **Requisitos relacionados:** todos los RF y RNF aplicables.
- **Archivos afectados:** `CONSTITUTION.md`, `PROJECT_SPEC.md`, `PLAN.md`, `TASKS.md`.
- **Dependencias:** Ninguna.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**
- [ ] Revisar los principios y restricciones de la Constitución.
- [ ] Revisar los requisitos funcionales RF-01 a RF-16.
- [ ] Revisar los requisitos no funcionales RNF-01 a RNF-08.
- [ ] Identificar las reglas de negocio y criterios de aceptación.
- [ ] Verificar que las tareas correspondan al alcance aprobado.
**Criterio de finalización:** los requisitos, restricciones y criterios de aceptación están identificados y relacionados con las actividades del proyecto.
**Evidencia:** documentos revisados y matriz de trazabilidad.

### T02 — Inspección de los proyectos y estructura existente
- **Objetivo:** conocer la estructura actual del repositorio web y backend, y revisar por separado el proyecto móvil.
- **Requisitos relacionados:** RNF-04, RNF-05.
- **Archivos afectados:** estructura del repositorio principal y repositorio móvil independiente.
- **Dependencias:** T01.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**
- [ ] Revisar la carpeta principal del proyecto.
- [ ] Identificar las estructuras `frontend/` y `backend/`.
- [ ] Revisar las tecnologías y dependencias existentes.
- [ ] Identificar los módulos y componentes ya desarrollados.
- [ ] Revisar por separado la estructura de la aplicación Flutter.
- [ ] Identificar funcionalidades incompletas, errores y necesidades de integración.
- [ ] Evitar modificar archivos sensibles de configuración.

**Criterio de finalización:** se conoce la estructura de los proyectos y se identifican los componentes existentes y pendientes.
**Evidencia:** registro de inspección y estructura documentada.

### T03 — Preparación del entorno y repositorios
- **Objetivo:** disponer de los entornos necesarios para trabajar y probar los componentes.
- **Requisitos relacionados:** RNF-04, RNF-05, RNF-08.
- **Archivos afectados:** configuraciones del frontend, backend y proyecto Flutter, según corresponda.
- **Dependencias:** T02.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**
- [ ] Verificar las herramientas y versiones instaladas.
- [ ] Comprobar la instalación de dependencias existentes.
- [ ] Verificar el funcionamiento inicial del frontend.
- [ ] Verificar el funcionamiento inicial del backend.
- [ ] Verificar la ejecución inicial de la aplicación móvil.
- [ ] Comprobar la conexión de desarrollo con la base de datos sin exponer credenciales.
- [ ] Revisar el estado de los repositorios y ramas de trabajo.

**Criterio de finalización:** los entornos disponibles permiten ejecutar los proyectos y comenzar el desarrollo.
**Evidencia:** registros de ejecución y pruebas iniciales.

## 5. Fase 2 — Desarrollo del núcleo
### T04 — Revisión e implementación de la base de datos
- **Objetivo:** verificar que la estructura de datos respalde las entidades y relaciones necesarias para el sistema.
- **Requisitos relacionados:** RF-01 a RF-13, RNF-06.
- **Archivos afectados:** `backend/` y archivos SQL existentes.
- **Dependencias:** T03.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**
- [ ] Revisar las entidades y relaciones definidas en `PROJECT_SPEC.md`.
- [ ] Compararlas con la estructura existente en PostgreSQL.
- [ ] Verificar las relaciones entre usuarios, roles y permisos.
- [ ] Verificar las entidades de productos, categorías, tallas, colores y variantes.
- [ ] Verificar las entidades de proveedores, compras y recepciones.
- [ ] Verificar las entidades de clientes, pedidos, ventas, pagos, abonos y domicilios.
- [ ] Identificar inconsistencias sin modificar datos existentes sin autorización.
- [ ] Documentar los ajustes necesarios.

**Criterio de finalización:** la estructura de datos está revisada y las diferencias frente a las entidades especificadas están documentadas.
**Evidencia:** esquema revisado, consultas de verificación y registro de cambios.

### T05 — Roles, permisos y usuarios

- **Objetivo:** implementar o completar la administración de acceso al sistema.
- **Módulos:** Roles, permisos y usuarios.
- **Requisitos relacionados:** RF-01, RF-02, RF-03; RNF-02.
- **Archivos afectados:** `backend/` y `frontend/`.
- **Dependencias:** T04.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Implementar o completar la administración de roles.
- [ ] Implementar la asignación y administración de permisos por rol.
- [ ] Implementar el registro, consulta y actualización de usuarios.
- [ ] Verificar la asociación entre usuarios y roles.
- [ ] Validar las credenciales y el acceso según los permisos establecidos.
- [ ] Probar los accesos autorizados y no autorizados.

**Criterio de finalización:** los usuarios pueden administrarse y el acceso se controla de acuerdo con los roles y permisos definidos.

**Evidencia:** pruebas funcionales y capturas de los módulos.

### T06 — Gestión de productos y características

- **Objetivo:** implementar o completar la administración de los productos y sus características comerciales.
- **Módulos:** Productos, categorías, tallas y colores.
- **Requisitos relacionados:** RF-04, RF-05, RF-06, RF-07; RNF-06.
- **Archivos afectados:** `backend/` y `frontend/`.
- **Dependencias:** T04.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Implementar el registro, consulta y actualización de productos.
- [ ] Administrar las categorías de productos.
- [ ] Administrar tallas y colores.
- [ ] Verificar la relación entre productos y sus variantes.
- [ ] Gestionar las imágenes asociadas a los productos.
- [ ] Verificar que las variantes correspondan a las características del producto.
- [ ] Validar precios, datos obligatorios y relaciones.
- [ ] Comprobar la integridad de la información.

**Criterio de finalización:** los productos y sus características pueden administrarse de forma coherente y validada.

**Evidencia:** pruebas de registro, consulta, actualización y visualización.

### T07 — Gestión de clientes y proveedores

- **Objetivo:** implementar o completar la administración de clientes y proveedores.
- **Módulos:** Clientes y proveedores.
- **Requisitos relacionados:** RF-08, RF-09.
- **Archivos afectados:** `backend/` y `frontend/`.
- **Dependencias:** T04, T05.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Implementar el registro y consulta de clientes.
- [ ] Implementar la actualización de información de clientes.
- [ ] Implementar el registro y consulta de proveedores.
- [ ] Implementar la actualización de información de proveedores.
- [ ] Validar los campos obligatorios.
- [ ] Verificar las relaciones con pedidos y compras.
- [ ] Probar los procesos de administración.

**Criterio de finalización:** clientes y proveedores pueden gestionarse y consultarse correctamente.

**Evidencia:** pruebas funcionales y registros de validación.

### T08 — Compras y recepciones

- **Objetivo:** implementar o completar el registro de compras y la recepción de productos.
- **Módulo:** Compras.
- **Requisitos relacionados:** RF-10; RNF-06.
- **Archivos afectados:** `backend/` y `frontend/`.
- **Dependencias:** T06, T07.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Registrar compras asociadas a proveedores.
- [ ] Asociar productos, cantidades y precios a cada compra.
- [ ] Implementar o completar los detalles de compra.
- [ ] Verificar el proceso de recepción de productos.
- [ ] Registrar los detalles de recepción según las reglas establecidas.
- [ ] Validar cantidades y relaciones entre compras y recepciones.
- [ ] Verificar los movimientos relacionados con los saldos de proveedores, cuando corresponda.
- [ ] Probar el flujo de compra y recepción.

**Criterio de finalización:** las compras y sus recepciones se registran de forma consistente y cumplen las reglas de negocio.

**Evidencia:** pruebas de compra, recepción y validación de datos.

### T09 — Ventas

- **Objetivo:** implementar o completar el proceso de registro y consulta de ventas.
- **Módulo:** Ventas.
- **Requisitos relacionados:** RF-11; RNF-06.
- **Archivos afectados:** `backend/` y `frontend/`.
- **Dependencias:** T06, T07.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Implementar el registro de ventas.
- [ ] Asociar los productos y cantidades correspondientes.
- [ ] Validar los precios y valores de las operaciones.
- [ ] Verificar las relaciones entre ventas y sus detalles.
- [ ] Implementar la consulta de ventas.
- [ ] Probar los escenarios normales y los errores previstos.

**Criterio de finalización:** las ventas se registran y consultan correctamente, conservando la integridad de sus datos.

**Evidencia:** pruebas funcionales y registros de ventas.

### T10 — Pedidos, pagos y abonos

- **Objetivo:** implementar o completar la gestión de pedidos y sus operaciones de pago y abonos.
- **Módulos:** Pedidos y pagos.
- **Requisitos relacionados:** RF-12; RNF-02, RNF-06.
- **Archivos afectados:** `backend/` y `frontend/`.
- **Dependencias:** T06, T07.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Registrar y consultar pedidos.
- [ ] Asociar los clientes y productos correspondientes.
- [ ] Administrar los detalles de cada pedido.
- [ ] Implementar el registro y consulta de pagos.
- [ ] Gestionar los abonos como parte del proceso de pedidos y pagos.
- [ ] Validar montos, métodos y estados de pago según las reglas de negocio.
- [ ] Verificar los comprobantes y la configuración de abonos contemplados en la especificación.
- [ ] Probar los cambios de estado del pedido.
- [ ] Validar los escenarios de error.

**Criterio de finalización:** los pedidos y sus pagos se administran correctamente, respetando las reglas comerciales definidas.

**Evidencia:** pruebas de pedidos, pagos y abonos.

### T11 — Domicilios

- **Objetivo:** implementar o completar la administración de domicilios asociados a pedidos.
- **Módulo:** Domicilios.
- **Requisitos relacionados:** RF-13.
- **Archivos afectados:** `backend/` y `frontend/`.
- **Dependencias:** T10.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Registrar domicilios relacionados con pedidos.
- [ ] Administrar la información de las zonas de envío.
- [ ] Verificar las relaciones con municipios y zonas.
- [ ] Gestionar los estados del domicilio según las reglas establecidas.
- [ ] Validar la información requerida para el envío.
- [ ] Probar la consulta y actualización de domicilios.

**Criterio de finalización:** los domicilios pueden registrarse y administrarse vinculados correctamente a sus pedidos.

**Evidencia:** pruebas de registro, consulta y actualización.

## 6. Fase 3 — Interfaz e integración

### T12 — Catálogo digital para clientes

- **Objetivo:** implementar o completar la visualización pública de los productos disponibles.
- **Módulo:** Catálogo digital.
- **Requisitos relacionados:** RF-04, RF-05, RF-06, RF-07, RF-14; RNF-03, RNF-05.
- **Archivos afectados:** `frontend/`.
- **Dependencias:** T06.
- **Responsable:** Desarrollo frontend web — área de cliente.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Implementar la visualización de productos.
- [ ] Mostrar imágenes e información comercial.
- [ ] Organizar la navegación por categorías.
- [ ] Mostrar las características disponibles de los productos.
- [ ] Conectar el catálogo con los datos proporcionados por el backend.
- [ ] Verificar la visualización en diferentes tamaños de pantalla.
- [ ] Probar la navegación y consulta de productos.

**Criterio de finalización:** los clientes pueden consultar el catálogo y visualizar la información disponible de los productos.

**Evidencia:** capturas y pruebas de navegación del catálogo.

### T13 — Interfaz administrativa web

- **Objetivo:** implementar o completar las interfaces necesarias para administrar los módulos del sistema.
- **Módulos:** roles, permisos, usuarios, productos, categorías, tallas, colores, clientes, proveedores, compras, ventas, pedidos y domicilios.
- **Requisitos relacionados:** RF-01 a RF-13; RNF-03, RNF-04.
- **Archivos afectados:** `frontend/`.
- **Dependencias:** T05, T06, T07, T08, T09, T10, T11.
- **Responsable:** Desarrollo frontend web — área administrativa.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Revisar y completar las pantallas administrativas.
- [ ] Conectar los formularios con los servicios del backend.
- [ ] Implementar las validaciones visuales correspondientes.
- [ ] Mostrar mensajes comprensibles de éxito y error.
- [ ] Verificar las tablas, consultas y acciones disponibles.
- [ ] Comprobar la navegación entre módulos.
- [ ] Mantener consistencia visual y adaptabilidad.

**Criterio de finalización:** los módulos administrativos permiten realizar las operaciones definidas y muestran correctamente sus resultados.

**Evidencia:** capturas y pruebas funcionales de cada módulo.

### T14 — Aplicación móvil Flutter

- **Objetivo:** revisar, completar e integrar la aplicación móvil independiente con los servicios del sistema.
- **Requisitos relacionados:** requisitos funcionales aplicables a las operaciones móviles definidas en `PROJECT_SPEC.md`; RNF-03, RNF-05, RNF-08.
- **Archivos afectados:** repositorio independiente de Flutter.
- **Dependencias:** T03 y los servicios del backend que utilice la aplicación.
- **Responsable:** Equipo de desarrollo móvil.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Revisar la estructura existente de Flutter.
- [ ] Identificar las pantallas y funcionalidades implementadas.
- [ ] Verificar la configuración de conexión con la API REST.
- [ ] Integrar los servicios requeridos por las funcionalidades móviles especificadas.
- [ ] Validar las respuestas y errores de la API.
- [ ] Probar la navegación y los flujos definidos.
- [ ] Verificar la compatibilidad en los dispositivos objetivo.

**Criterio de finalización:** la aplicación móvil funciona de acuerdo con su alcance y se comunica correctamente con el backend.

**Evidencia:** pruebas en dispositivo y registros de integración.

### T15 — Desarrollo de Mi Vestidor

- **Objetivo:** implementar y validar la funcionalidad de prueba virtual de prendas en tiempo real, de acuerdo con la viabilidad técnica y los requisitos aprobados.
- **Módulo:** Mi Vestidor.
- **Requisitos relacionados:** RF-15, RF-16; RNF-01, RNF-02, RNF-05, RNF-07.
- **Archivos afectados:** componentes correspondientes de `frontend/` y dependencias técnicas aprobadas.
- **Dependencias:** T06, T12 y T03.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Investigar y validar la viabilidad de las tecnologías propuestas para el seguimiento corporal y la visualización.
- [ ] Verificar la compatibilidad del navegador y los dispositivos.
- [ ] Implementar la solicitud de permiso para utilizar la cámara.
- [ ] Implementar la activación de la cámara después de la autorización.
- [ ] Incorporar el seguimiento corporal.
- [ ] Preparar la representación visual de las prendas.
- [ ] Vincular la visualización con los productos y sus imágenes.
- [ ] Verificar la visualización en tiempo real.
- [ ] Implementar el cierre de la funcionalidad y la detención de la cámara y el seguimiento.
- [ ] Verificar que la prueba virtual no modifique los datos comerciales del producto.
- [ ] Informar las limitaciones y evitar garantizar el ajuste físico real de una prenda.

**Criterio de finalización:** la funcionalidad permite realizar la experiencia virtual dentro de los dispositivos compatibles, respeta los permisos y detiene la cámara y el seguimiento al cerrarse.

**Evidencia:** demostración funcional, pruebas de cámara y registro de compatibilidad.

### T16 — Integración general

- **Objetivo:** comprobar la comunicación y el funcionamiento conjunto de los componentes del sistema.
- **Requisitos relacionados:** RF-01 a RF-16 y RNF-01 a RNF-08, según aplicabilidad.
- **Archivos afectados:** repositorios web, backend y móvil.
- **Dependencias:** T05 a T15.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Verificar la comunicación entre frontend web y backend.
- [ ] Verificar la comunicación entre aplicación móvil y backend.
- [ ] Comprobar que los datos se consulten y registren correctamente.
- [ ] Validar las respuestas de los servicios de la API REST.
- [ ] Verificar los permisos de acceso.
- [ ] Comprobar los flujos completos entre módulos relacionados.
- [ ] Registrar y corregir errores de integración.
- [ ] Ejecutar nuevamente las pruebas afectadas por los cambios.

**Criterio de finalización:** los componentes integrados intercambian información correctamente y los flujos definidos funcionan de extremo a extremo.

**Evidencia:** pruebas de integración y registros de ejecución.

## 7. Fase 4 — Pruebas

### T17 — Ejecución de pruebas y validación de requisitos

- **Objetivo:** comprobar que las funcionalidades implementadas cumplen los criterios de aceptación y las restricciones del proyecto.
- **Requisitos relacionados:** RF-01 a RF-16, RNF-01 a RNF-08.
- **Archivos afectados:** componentes de los repositorios web, backend y móvil; documentación de pruebas.
- **Dependencias:** T16.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Ejecutar pruebas unitarias disponibles.
- [ ] Ejecutar pruebas de integración.
- [ ] Ejecutar los casos de prueba CP-01 a CP-16 definidos en `PROJECT_SPEC.md`.
- [ ] Validar los criterios de aceptación CA-01 a CA-19.
- [ ] Probar entradas válidas e inválidas.
- [ ] Verificar los permisos y controles de seguridad.
- [ ] Validar la integridad de los datos.
- [ ] Comprobar el comportamiento ante errores.
- [ ] Probar la compatibilidad de las interfaces.
- [ ] Validar el comportamiento de Mi Vestidor y el cierre de la cámara.
- [ ] Registrar resultados y evidencias.
- [ ] Corregir defectos prioritarios y repetir las pruebas afectadas.

**Criterio de finalización:** los resultados de las pruebas están registrados y los criterios de aceptación han sido verificados; los defectos pendientes están documentados.

**Evidencia:** matriz de pruebas, capturas, registros y reportes de errores.

## 8. Fase 5 — Documentación y entrega

### T18 — Documentación técnica y de usuario

- **Objetivo:** completar la documentación necesaria para comprender, instalar, ejecutar y utilizar el sistema.
- **Requisitos relacionados:** RNF-03, RNF-04.
- **Archivos afectados:** `README.md`, `docs/` y documentos del proyecto.
- **Dependencias:** T17.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Actualizar el `README.md` del repositorio principal.
- [ ] Documentar los requisitos previos y la instalación.
- [ ] Documentar la ejecución del frontend y backend.
- [ ] Documentar la configuración necesaria sin incluir secretos.
- [ ] Documentar la ejecución de la aplicación Flutter en su repositorio.
- [ ] Explicar los módulos y funcionalidades principales.
- [ ] Documentar la conexión mediante la API REST.
- [ ] Registrar limitaciones técnicas y errores conocidos.
- [ ] Actualizar la documentación de pruebas.

**Criterio de finalización:** la documentación permite comprender y ejecutar los componentes del sistema sin exponer información sensible.

**Evidencia:** documentos actualizados y verificados.

### T19 — Revisión y entrega final

- **Objetivo:** verificar el cumplimiento del alcance y preparar la entrega académica del proyecto.
- **Requisitos relacionados:** todos los RF, RNF y criterios de aceptación aplicables.
- **Archivos afectados:** repositorios y documentación del proyecto.
- **Dependencias:** T18.
- **Responsable:** Equipo de desarrollo.
- **Estado:** Pendiente.

**Actividades:**

- [ ] Revisar los criterios de aceptación.
- [ ] Comprobar las restricciones establecidas.
- [ ] Verificar que no existan credenciales expuestas.
- [ ] Revisar la organización de los repositorios.
- [ ] Comprobar que las pruebas tengan sus evidencias.
- [ ] Verificar el estado de las ramas y cambios pendientes.
- [ ] Preparar la demostración del sistema.
- [ ] Organizar los documentos y evidencias para la entrega.
- [ ] Registrar las limitaciones que no hayan podido resolverse.

**Criterio de finalización:** el proyecto está organizado, documentado y cuenta con evidencias de las funcionalidades y pruebas realizadas.

**Evidencia:** repositorios revisados, documentación y demostración final.

## 9. Registro de errores

| ID | Error | Tarea relacionada | Estado |
|---|---|---|---|
| BUG-01 | Por registrar durante las pruebas | Según corresponda | Pendiente |

Los errores se documentarán cuando sean identificados. No se registrarán errores hipotéticos como si fueran defectos encontrados.

## 10. Resumen de avance

| Tarea | Responsable | Estado | Evidencia |
|---|---|---|---|
| T01 — Revisión de requisitos | Equipo de desarrollo | Pendiente | Por registrar |
| T02 — Inspección de proyectos | Equipo de desarrollo | Pendiente | Por registrar |
| T03 — Preparación del entorno | Equipo de desarrollo | Pendiente | Por registrar |
| T04 — Base de datos | Equipo de desarrollo | Pendiente | Por registrar |
| T05 — Roles, permisos y usuarios | Equipo de desarrollo | Pendiente | Por registrar |
| T06 — Productos y características | Equipo de desarrollo | Pendiente | Por registrar |
| T07 — Clientes y proveedores | Equipo de desarrollo | Pendiente | Por registrar |
| T08 — Compras y recepciones | Equipo de desarrollo | Pendiente | Por registrar |
| T09 — Ventas | Equipo de desarrollo | Pendiente | Por registrar |
| T10 — Pedidos, pagos y abonos | Equipo de desarrollo | Pendiente | Por registrar |
| T11 — Domicilios | Equipo de desarrollo | Pendiente | Por registrar |
| T12 — Catálogo digital | Desarrollo frontend web — cliente | Pendiente | Por registrar |
| T13 — Interfaz administrativa | Desarrollo frontend web — administrativo | Pendiente | Por registrar |
| T14 — Aplicación móvil | Equipo de desarrollo móvil | Pendiente | Por registrar |
| T15 — Mi Vestidor | Equipo de desarrollo | Pendiente | Por registrar |
| T16 — Integración general | Equipo de desarrollo | Pendiente | Por registrar |
| T17 — Pruebas y validación | Equipo de desarrollo | Pendiente | Por registrar |
| T18 — Documentación | Equipo de desarrollo | Pendiente | Por registrar |
| T19 — Entrega final | Equipo de desarrollo | Pendiente | Por registrar |

Los estados de esta tabla son iniciales. Deben actualizarse conforme se ejecuten las tareas y se recopilen evidencias.

## 11. Checklist final

- [ ] Tareas obligatorias terminadas y comprobadas.
- [ ] Requisitos funcionales implementados o con su estado debidamente documentado.
- [ ] Requisitos no funcionales verificados.
- [ ] Restricciones de la Constitución respetadas.
- [ ] Pruebas documentadas.
- [ ] Errores críticos resueltos.
- [ ] Limitaciones conocidas registradas.
- [ ] Código y documentación entregados.
- [ ] Evidencias organizadas.

## 12. Cierre

- **Estado del proyecto:** Pendiente.
- **Tareas completadas:** 0 de 19 (registro inicial).
- **Pruebas ejecutadas:** Por registrar.
- **Errores pendientes:** Por determinar durante las pruebas.
- **Observaciones:** este documento establece la organización inicial del trabajo. Los estados, responsables y evidencias deberán actualizarse durante la ejecución del proyecto.