import { useParams } from "react-router";

export default function SpotPage() {
    // The :id part of the URL, as text: /spots/12 gives "12".
    const { id } = useParams();

    return (
        <section>
            <h1>Spot {id}</h1>
            <p>Details, reviews and hotspot status for this spot.</p>
        </section>
    );
}
