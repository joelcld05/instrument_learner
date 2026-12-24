// Biblioteca local de partituras propias, en IndexedDB. Nada sale del dispositivo.

export interface StoredScore {
  id: number;
  /** Nombre del archivo que subió el usuario. */
  name: string;
  /** MusicXML ya descomprimido. */
  xml: string;
}

const DB_NAME = 'library';
const STORE = 'scores';

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Abre la base, ejecuta una operación y espera a que quede escrita. */
async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => Promise<T>,
): Promise<T> {
  const open = indexedDB.open(DB_NAME, 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
  };
  const db = await result(open);
  try {
    const transaction = db.transaction(STORE, mode);
    const finished = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error); // p. ej. sin espacio
    });
    const [value] = await Promise.all([action(transaction.objectStore(STORE)), finished]);
    return value;
  } finally {
    db.close();
  }
}

export function listScores(): Promise<StoredScore[]> {
  return run('readonly', (store) => result<StoredScore[]>(store.getAll()));
}

/** Guarda una partitura y devuelve su id. Si ya estaba idéntica, no la duplica. */
export function addScore(name: string, xml: string): Promise<number> {
  return run('readwrite', async (store) => {
    // ponytail: recorre toda la biblioteca; con miles de partituras convendría un índice por hash.
    const all = await result<StoredScore[]>(store.getAll());
    const same = all.find((score) => score.name === name && score.xml === xml);
    return same?.id ?? Number(await result(store.add({ name, xml })));
  });
}

export async function removeScore(id: number): Promise<void> {
  await run('readwrite', (store) => result(store.delete(id)));
}
