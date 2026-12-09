import { useEffect, useState } from "react";

/* Loads data once when the page opens. Returns [data, setData]; data is null until it arrives. */
export default function useApiData(load) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let active = true;
    load().then((result) => {
      if (active) setData(result);
    });
    return () => {
      active = false;
    };
    // The loader is fixed for each page, so it only runs on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return [data, setData];
}
