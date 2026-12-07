import { useEffect, useState } from 'react'
import { api } from '../api/client'

function ProtectedRepairPhoto({ src }: { src: string }) {
  const [objectUrl, setObjectUrl] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    let localUrl = ''
    api.get<Blob>(src, { responseType: 'blob' })
      .then(({ data }) => {
        localUrl = URL.createObjectURL(data)
        if (active) setObjectUrl(localUrl)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
      if (localUrl) URL.revokeObjectURL(localUrl)
    }
  }, [src])

  if (failed) return <p className="workspace-error" role="alert">Photo could not be loaded.</p>
  if (!objectUrl) return <p className="workspace-message">Loading photo…</p>
  return (
    <a href={objectUrl} target="_blank" rel="noreferrer">
      <img src={objectUrl} alt="Customer-provided appliance photo" />
    </a>
  )
}

export default ProtectedRepairPhoto
