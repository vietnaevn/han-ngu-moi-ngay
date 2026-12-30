const videoShelf = (() => {
  let connection;
  function open() {
    if (!connection) connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('hanngu-video-library', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('videos', {keyPath: 'id'});
        request.result.createObjectStore('captions');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return connection;
  }
  async function store(name, mode, operation) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(name, mode);
      const request = operation(transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  }
  return {
    remember: video => store('videos', 'readwrite', s => s.put(video)),
    list: () => store('videos', 'readonly', s => s.getAll()),
    save: (id, rows) => store('captions', 'readwrite', s => s.put(rows, id)),
    read: id => store('captions', 'readonly', s => s.get(id))
  };
})();
