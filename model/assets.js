const reflectionsUrl = new URL('../media/studio-reflections.bin', import.meta.url);
const liteWoodUrl = new URL('../media/studio-wood-lite.webp', import.meta.url);

export function createSynthAssets(container) {
    const graphite = container.dataset.synthGraphite;
    const directory = new URL('./', new URL(graphite, document.baseURI));
    const images = new Map();
    function image(url) {
        if (!images.has(url)) {
            const source = new Image();
            source.decoding = 'async';
            source.fetchPriority = 'low';
            source.src = url;
            const pending = source.decode().then(() => source).catch((error) => {
                images.delete(url);
                throw error;
            });
            images.set(url, pending);
        }
        return images.get(url);
    }

    const loadPanel = () => image(graphite);
    const loadWood = (lite) => lite ? Promise.all([image(liteWoodUrl)]) : Promise.all(['color', 'normal', 'rough'].map(
        (channel) => image(new URL('studio-wood-' + channel + '.webp', directory).href),
    ));
    let reflections;
    const loadReflections = () => {
        if (!('DecompressionStream' in window)) return Promise.resolve(null);
        reflections ??= fetch(reflectionsUrl, { priority: 'low' })
            .then((response) => {
                if (!response.ok || !response.body) return null;
                const unpacked = response.body.pipeThrough(new DecompressionStream('gzip'));
                return new Response(unpacked).arrayBuffer();
            })
            .catch(() => null);
        return reflections;
    };

    return { loadPanel, loadWood, loadReflections };
}
