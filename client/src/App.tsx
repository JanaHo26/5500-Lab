import { useState, type ReactElement } from 'react'
import { getCurrentUserId, type Resource } from './api/campushubApi'
import BookingForm from './components/BookingForm'
import ResourceList from './components/ResourceList'
import UserReservations from './components/UserReservations'
import styles from './App.module.css'

// No login screen yet: the user comes from the dev token in client/.env.local
const CURRENT_USER_ID = getCurrentUserId()

function App(): ReactElement {
  const [selectedResource, setSelectedResource] = useState<Resource | null>(null)
  const [refreshKey, setRefreshKey] = useState<number>(0)

  if (!CURRENT_USER_ID) {
    return (
      <main className={styles.app}>
        <h1>CampusHub</h1>
        <p>
          You're not signed in. Run <code>npm run token</code> in the project
          root and put the result in <code>client/.env.local</code> as{' '}
          <code>VITE_API_TOKEN=...</code>, then restart the dev server.
        </p>
      </main>
    )
  }

  return (
    <main className={styles.app}>
      <h1>CampusHub</h1>
      <ResourceList
        selectedResourceId={selectedResource?.id ?? null}
        onSelect={setSelectedResource}
      />
      <div className={styles.columns}>
        <BookingForm
          resource={selectedResource}
          userId={CURRENT_USER_ID}
          onBooked={(): void => setRefreshKey((key) => key + 1)}
        />
        <UserReservations userId={CURRENT_USER_ID} refreshKey={refreshKey} />
      </div>
    </main>
  )
}

export default App
