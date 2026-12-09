# admin

Admin panel for the Freelance Market RAG chatbot. React + Vite + react-router-dom, plain CSS.
Converted from `design/admin-design.html`.

```
npm install
npm run dev        # http://localhost:5174
npm run build
```

## Data

Every page loads and saves through `src/services/adminApi.js`. For now it answers from
`src/data/mockData.js`, and changes last until the page reloads. To connect the server, change only
`adminApi.js`, then remove the "Sample data" pill in `src/layout/Topbar.jsx`.

## Sign-in

Design only: submitting the login form sets a "signed in" flag in memory. Nothing typed is checked
or stored. Reloading the page signs you out. Real auth comes with the server.
