import { useEffect, useRef, useState } from 'react'
import { Plus, Upload, X } from 'lucide-react'
import { subirImagenCloudinary } from '../../../shared/services/cloudinary'
import { urlImagen } from '../../../shared/utils/imagenes'
import Tooltip from '../../../shared/components/tooltip/Tooltip'

const normalizarFotos = (fotos) => [...new Set((Array.isArray(fotos) ? fotos : [])
  .filter((foto) => typeof foto === 'string')
  .map((foto) => foto.trim())
  .filter(Boolean))].slice(0, 6)

export default function AgregadorFotos({
  titulo,
  fotos = [],
  onChange,
  categoria,
  producto,
  color = 'general',
  disabled = false,
  visible = true,
  onUploadingChange,
  galleryKey = color,
  // MI VESTIDOR (etapa 3): recibe los archivos elegidos para subir, para
  // analizarlos en paralelo. No afecta a la subida aunque falle.
  onArchivosSeleccionados,
}) {
  const [fotoPendiente, setFotoPendiente] = useState('')
  const [error, setError] = useState('')
  const [noCargadas, setNoCargadas] = useState({})
  const [subidas, setSubidas] = useState([])
  const [procesando, setProcesando] = useState(false)
  const inputRef = useRef(null)
  const procesandoRef = useRef(false)
  // Keep the upload context owned by this gallery instance. Read it when the
  // upload starts so a rerender cannot leave an event handler using stale props.
  const contextoSubidaRef = useRef({ categoria, producto, color, galleryKey })
  contextoSubidaRef.current = { categoria, producto, color, galleryKey }
  const fotosRef = useRef(normalizarFotos(fotos))
  const subidasRef = useRef([])

  useEffect(() => { fotosRef.current = normalizarFotos(fotos) }, [fotos])
  useEffect(() => { subidasRef.current = subidas }, [subidas])
  useEffect(() => () => {
    subidasRef.current.forEach((subida) => URL.revokeObjectURL(subida.preview))
  }, [])

  const publicarFotos = (siguientes) => {
    const limpias = normalizarFotos(siguientes)
    fotosRef.current = limpias
    onChange(limpias)
    setNoCargadas((actuales) => Object.fromEntries(
      limpias.filter((foto) => Object.prototype.hasOwnProperty.call(actuales, foto))
        .map((foto) => [foto, actuales[foto]])
    ))
    setError('')
  }

  const agregarFoto = () => {
    const foto = fotoPendiente.trim()
    if (!foto) return setError('Pega un enlace o nombre de archivo.')
    if (fotosRef.current.includes(foto)) return setError('Esa foto ya está agregada.')
    if (fotosRef.current.length >= 6) return setError('Puedes agregar máximo 6 fotos.')
    publicarFotos([...fotosRef.current, foto])
    setFotoPendiente('')
  }

  const moverFoto = (indice, desplazamiento) => {
    const destino = indice + desplazamiento
    if (destino < 0 || destino >= fotosRef.current.length) return
    const siguientes = [...fotosRef.current]
    ;[siguientes[indice], siguientes[destino]] = [siguientes[destino], siguientes[indice]]
    publicarFotos(siguientes)
  }

  const subirArchivos = async (archivos) => {
    if (procesandoRef.current) {
      const mensaje = 'Ya hay una subida en curso en este bloque.'
      console.warn(`[AgregadorFotos] subida ignorada: procesandoRef=true; galería=${galleryKey}`)
      setError(mensaje)
      return
    }
    const contextoSubida = contextoSubidaRef.current
    const seleccion = Array.from(archivos || [])
    if (!seleccion.length) {
      const mensaje = 'No se recibió ningún archivo. Vuelve a elegir una imagen.'
      console.warn(`[AgregadorFotos] subida cancelada: lista de archivos vacía; galería=${contextoSubida.galleryKey}`)
      setError(mensaje)
      return
    }
    if (!contextoSubida.categoria?.trim() || !contextoSubida.producto?.trim()) {
      const mensaje = 'Elige la categoría y escribe el nombre del producto para subir fotos'
      console.warn(`[AgregadorFotos] subida cancelada: contexto incompleto (categoria=${JSON.stringify(contextoSubida.categoria)}, producto=${JSON.stringify(contextoSubida.producto)}, color=${JSON.stringify(contextoSubida.color)}, galería=${JSON.stringify(contextoSubida.galleryKey)})`)
      setError(mensaje)
      return
    }
    if (fotosRef.current.length >= 6) {
      const mensaje = 'Máximo 6 fotos por bloque.'
      console.warn(`[AgregadorFotos] subida cancelada: límite de 6 fotos alcanzado; galería=${contextoSubida.galleryKey}`)
      setError(mensaje)
      return
    }
    try {
      onArchivosSeleccionados?.(seleccion)
    } catch (errorAnalisis) {
      console.warn(`[AgregadorFotos] no se pudo iniciar el análisis de MI VESTIDOR; galería=${contextoSubida.galleryKey}`, errorAnalisis)
    }
    procesandoRef.current = true
    setProcesando(true)
    let fotosActuales = [...fotosRef.current]
    setError('')
    try {
      onUploadingChange?.(contextoSubida.galleryKey, true)
      for (const archivo of seleccion) {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
        const preview = URL.createObjectURL(archivo)
        if (fotosActuales.length >= 6) {
          const mensaje = 'Máximo 6 fotos por bloque.'
          console.warn(`[AgregadorFotos] archivo rechazado: límite de 6 fotos alcanzado; archivo=${JSON.stringify(archivo.name)}, galería=${contextoSubida.galleryKey}`)
          setError(mensaje)
          setSubidas((actuales) => [...actuales, { id, nombre: archivo.name, preview, progreso: 0, error: mensaje }])
          continue
        }
        setSubidas((actuales) => [...actuales, { id, nombre: archivo.name, preview, progreso: 0, error: '' }])
        try {
          const secureUrl = await subirImagenCloudinary(archivo, {
            categoria: contextoSubida.categoria,
            color: contextoSubida.color,
            producto: contextoSubida.producto,
            onProgreso: (progreso) => setSubidas((actuales) => actuales.map((subida) =>
              subida.id === id ? { ...subida, progreso } : subida
            )),
          })
          if (fotosActuales.includes(secureUrl)) {
            setSubidas((actuales) => actuales.map((subida) => subida.id === id
              ? { ...subida, error: 'Esta foto ya está agregada.' }
              : subida
            ))
            URL.revokeObjectURL(preview)
            continue
          }
          fotosActuales = [...fotosActuales, secureUrl]
          publicarFotos(fotosActuales)
          URL.revokeObjectURL(preview)
          setSubidas((actuales) => actuales.filter((subida) => subida.id !== id))
        } catch (uploadError) {
          const mensaje = uploadError?.message || 'No se pudo subir esta foto.'
          console.warn(`[AgregadorFotos] fallo al subir archivo=${JSON.stringify(archivo.name)} galería=${contextoSubida.galleryKey}: ${mensaje}`, uploadError)
          setError(mensaje)
          setSubidas((actuales) => actuales.map((subida) => subida.id === id
            ? { ...subida, error: mensaje }
            : subida
          ))
        }
      }
    } catch (errorSubida) {
      const mensaje = errorSubida?.message || 'No se pudo iniciar la subida de fotos.'
      console.warn(`[AgregadorFotos] error inesperado en el flujo de subida; galería=${contextoSubida.galleryKey}: ${mensaje}`, errorSubida)
      setError(mensaje)
    } finally {
      procesandoRef.current = false
      setProcesando(false)
      try {
        onUploadingChange?.(contextoSubida.galleryKey, false)
      } catch (errorNotificacion) {
        console.warn(`[AgregadorFotos] no se pudo notificar el fin de subida; galería=${contextoSubida.galleryKey}`, errorNotificacion)
        setError('La carga terminó, pero no se pudo actualizar el estado del formulario.')
      }
    }
  }

  const quitarSubida = (subida) => {
    URL.revokeObjectURL(subida.preview)
    setSubidas((actuales) => actuales.filter((foto) => foto.id !== subida.id))
  }

  return (
    <section
      className="producto-form-group producto-fotos-group producto-fotos-aggregator"
      hidden={!visible}
      onDragOver={(evento) => evento.preventDefault()}
      onDrop={(evento) => { evento.preventDefault(); subirArchivos(evento.dataTransfer.files) }}
    >
      <label>{titulo}</label>
      <div className="producto-fotos-add-row">
        <input
          type="text"
          className="producto-fotos-input"
          placeholder="Pega un enlace o nombre de archivo"
          aria-label={`Enlace o nombre de la foto para ${titulo}`}
          value={fotoPendiente}
          disabled={disabled || fotos.length >= 6 || procesando}
          onChange={(evento) => { setFotoPendiente(evento.target.value); setError('') }}
          onKeyDown={(evento) => { if (evento.key === 'Enter') { evento.preventDefault(); agregarFoto() } }}
        />
        <button type="button" className="producto-fotos-add-button" disabled={disabled || procesando} onClick={agregarFoto}>
          <Plus size={15} /> Agregar foto
        </button>
        <input
          ref={inputRef}
          className="producto-fotos-file-input"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(evento) => {
            const archivos = Array.from(evento.currentTarget.files || [])
            evento.currentTarget.value = ''
            void subirArchivos(archivos)
          }}
        />
        <button
          type="button"
          className="producto-fotos-add-button producto-fotos-upload-button"
          disabled={disabled || procesando || fotos.length >= 6 || !categoria?.trim() || !producto?.trim()}
          onClick={() => {
            if (!inputRef.current) {
              const mensaje = 'No se pudo abrir el selector de archivos.'
              console.warn(`[AgregadorFotos] click de subida ignorado: inputRef vacío; galería=${galleryKey}`)
              setError(mensaje)
              return
            }
            inputRef.current.click()
          }}
        >
          <Upload size={15} /> Subir foto
        </button>
      </div>
      {(!categoria?.trim() || !producto?.trim()) && (
        <span className="producto-fotos-error">Elige la categoría y escribe el nombre del producto para subir fotos</span>
      )}
      {fotos.length >= 6 && <span className="producto-fotos-error">Máximo 6 fotos por bloque.</span>}
      {procesando && <span role="status" className="producto-fotos-error">Subiendo fotos…</span>}
      {error && <span role="alert" className="producto-fotos-error">{error}</span>}

      <div className="producto-fotos-grid">
        {subidas.map((subida) => (
          <div className="producto-foto-card producto-foto-upload-card" key={subida.id}>
            <img className="producto-foto-preview" src={subida.preview} alt={`Subida ${subida.nombre}`} />
            {!subida.error && <div className="producto-foto-progress-track"><span style={{ width: `${subida.progreso}%` }} /></div>}
            {subida.error && (
              <div className="producto-foto-upload-error">
                <span>{subida.error}</span>
                <Tooltip texto="Quitar archivo"><button type="button" aria-label={`Quitar ${subida.nombre}`} onClick={() => quitarSubida(subida)}><X size={13} /></button></Tooltip>
              </div>
            )}
          </div>
        ))}
        {fotos.map((foto, indice) => {
          const src = urlImagen(foto, { ancho: 200 })
          const noCargada = Boolean(noCargadas[foto] || !src)
          return (
            <div className="producto-foto-card" key={`${foto}-${indice}`}>
              {!noCargada ? (
                <img className="producto-foto-preview" src={src} alt={`Foto ${indice + 1} de ${titulo}`} onLoad={() => setNoCargadas((actuales) => ({ ...actuales, [foto]: false }))} onError={() => setNoCargadas((actuales) => ({ ...actuales, [foto]: true }))} />
              ) : <div className="producto-foto-no-cargada">No se pudo cargar</div>}
              {indice === 0 ? <span className="producto-foto-principal">Principal</span> : (
                <button type="button" className="producto-foto-hacer-principal" disabled={disabled} onClick={() => moverFoto(indice, -indice)}>Hacer principal</button>
              )}
              <Tooltip texto="Quitar foto"><button type="button" className="producto-foto-quitar" aria-label={`Quitar foto ${indice + 1}`} disabled={disabled} onClick={() => publicarFotos(fotos.filter((_, i) => i !== indice))}><X size={14} /></button></Tooltip>
              <div className="producto-foto-mover">
                <Tooltip texto="Mover a la izquierda"><button type="button" aria-label="Mover a la izquierda" disabled={disabled || indice === 0} onClick={() => moverFoto(indice, -1)}>◀</button></Tooltip>
                <Tooltip texto="Mover a la derecha"><button type="button" aria-label="Mover a la derecha" disabled={disabled || indice === fotos.length - 1} onClick={() => moverFoto(indice, 1)}>▶</button></Tooltip>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
