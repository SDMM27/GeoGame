// Web only (index.web.js). Skia records a new SkPicture on every frame of an animation (a pan, a pinch, the map flying
// to a country) and hands it to the view, which drops the previous one without deleting it. A picture keeps its own
// copy of every path it draws (the whole world, twice, for the game maps) in CanvasKit's WebAssembly memory, which the
// garbage collector does not see: it is only freed whenever a collection happens to run. Safari on iPhone killed the
// tab well before that, and the page reloaded in the middle of the game. So each view's previous picture is deleted
// as soon as a new one replaces it, or when the canvas is removed between rounds.

type Picture = { dispose?: () => void }
type ViewApi = {
  views?: Record<string, unknown>
  deferedPictures: Record<string, Picture | undefined>
  setJsiProperty: (nativeId: number | string, name: string, value: unknown) => void
  releaseCanvas?: (nativeId: number) => void
}

export function releaseReplacedPictures(api: ViewApi | undefined = (globalThis as { SkiaViewApi?: ViewApi }).SkiaViewApi) {
  if (!api || api.releaseCanvas) return
  const shown = new Map<string, Picture>()
  const removed = new Set<string>()
  api.releaseCanvas = (nativeId) => {
    const key = String(nativeId)
    removed.add(key)
    const picture = shown.get(key)
    shown.delete(key)
    if (api.views) delete api.views[key]
    delete api.deferedPictures[key]
    picture?.dispose?.()
  }
  const setJsiProperty = api.setJsiProperty.bind(api)
  api.setJsiProperty = (nativeId, name, value) => {
    const key = String(nativeId)
    // Animation work already queued when a canvas unmounts can still deliver a frame.
    if (name === 'picture' && removed.has(key)) {
      ;(value as Picture | undefined)?.dispose?.()
      return
    }
    setJsiProperty(nativeId, name, value)
    if (name !== 'picture' || !value) return
    const previous = shown.get(key)
    shown.set(key, value as Picture)
    if (!previous || previous === value) return
    // A view registered later would otherwise be handed a deleted picture
    if (api.deferedPictures[key] === previous) delete api.deferedPictures[key]
    previous.dispose?.()
  }
}

export function releaseWebCanvas(nativeId: number) {
  (globalThis as { SkiaViewApi?: ViewApi }).SkiaViewApi?.releaseCanvas?.(nativeId)
}
