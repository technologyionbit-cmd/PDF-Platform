import { useEffect, useState } from 'react';

/** Object URL for a File/Blob, revoked automatically when the file changes or on unmount. */
export default function useObjectUrl(file) {
  const [entry, setEntry] = useState({ file: null, url: null });
  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    // Syncing with an external resource (the browser's object URL registry).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEntry({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return file && entry.file === file ? entry.url : null;
}
