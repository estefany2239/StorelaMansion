import { useEffect, useRef, useState } from 'react'
import { Plus, Upload, X } from 'lucide-react'
import { subirImagenCloudinary } from '../../../shared/services/cloudinary'
import { urlImagen } from '../../../shared/utils/imagenes'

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
}) {
  const [fotoPendiente, setFotoPendiente] = useState('')
  const [error, setError] = useState('')
  const [noCargadas, setNoCargadas] = useState({})
  const [subidas, setSubidas] = useState([])
  const inputRef = useRef(null)
  const procesandoRef = useRef(false)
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
    if (procesandoRef.current) return
    const seleccion = Array.from(archivos || [])
    if (!seleccion.length) return
    if (!categoria?.trim() || !producto?.trim()) {
      setError('Elige la categoría y escribe el nombre del producto para subir fotos')
      return
    }
    procesandoRef.current = true
    onUploadingChange?.(galleryKey, true)
    let fotosActuales = [...fotosRef.current]
    setError('')
    try {
      for (const archivo of seleccion) {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
        const preview = URL.createObjectURL(archivo)
        if (fotosActuales.length >= 6) {
          setSubidas((actuales) => [...actuales, { id, nombre: archivo.name, preview, progreso: 0, error: 'Puedes agregar máximo 6 fotos.' }])
          continue
        }
        setSubidas((actuales) => [...actuales, { id, nombre: archivo.name, preview, progreso: 0, error: '' }])
        try {
          const secureUrl = await subirImagenCloudinary(archivo, {
            categoria,
            color,
            producto,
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
          setError(mensaje.includes('Falta configurar Cloudinary') ? 'Falta configurar Cloudinary' : '')
          setSubidas((actuales) => actuales.map((subida) => subida.id === id
            ? { ...subida, error: mensaje }
            : subida
          ))
        }
      }
    } finally {
      procesandoRef.current = false
      onUploadingChange?.(galleryKey, false)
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
          disabled={disabled || fotos.length >= 6 || procesandoRef.current}
          onChange={(evento) => { setFotoPendiente(evento.target.value); setError('') }}
          onKeyDown={(evento) => { if (evento.key === 'Enter') { evento.preventDefault(); agregarFoto() } }}
        />
        <button type="button" className="producto-fotos-add-button" disabled={disabled || procesandoRef.current} onClick={agregarFoto}>
          <Plus size={15} /> Agregar foto
        </button>
        <input
          ref={inputRef}
          className="producto-fotos-file-input"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(evento) => { subirArchivos(evento.target.files); evento.target.value = '' }}
        />
        <button
          type="button"
          className="producto-fotos-add-button producto-fotos-upload-button"
          disabled={disabled || procesandoRef.current || fotos.length >= 6 || !categoria?.trim() || !producto?.trim()}
          onClick={() => inputRef.current?.click()}
        >
          <Upload size={15} /> Subir foto
        </button>
      </div>
      {(!categoria?.trim() || !producto?.trim()) && (
        <span className="producto-fotos-error">Elige la categoría y escribe el nombre del producto para subir fotos</span>
      )}
      {error && <span className="producto-fotos-error">{error}</span>}

      <div className="producto-fotos-grid">
        {subidas.map((subida) => (
          <div className="producto-foto-card producto-foto-upload-card" key={subida.id}>
            <img className="producto-foto-preview" src={subida.preview} alt={`Subida ${subida.nombre}`} />
            {!subida.error && <div className="producto-foto-progress-track"><span style={{ width: `${subida.progreso}%` }} /></div>}
            {subida.error && (
              <div className="producto-foto-upload-error">
                <span>{subida.error}</span>
                <button type="button" aria-label={`Quitar ${subida.nombre}`} onClick={() => quitarSubida(subida)}><X size={13} /></button>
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
              <button type="button" className="producto-foto-quitar" title="Quitar foto" aria-label={`Quitar foto ${indice + 1}`} disabled={disabled} onClick={() => publicarFotos(fotos.filter((_, i) => i !== indice))}><X size={14} /></button>
              <div className="producto-foto-mover">
                <button type="button" title="Mover a la izquierda" aria-label="Mover a la izquierda" disabled={disabled || indice === 0} onClick={() => moverFoto(indice, -1)}>◀</button>
                <button type="button" title="Mover a la derecha" aria-label="Mover a la derecha" disabled={disabled || indice === fotos.length - 1} onClick={() => moverFoto(indice, 1)}>▶</button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
