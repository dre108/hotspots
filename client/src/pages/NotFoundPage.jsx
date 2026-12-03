import { Link } from "react-router";

export default function NotFoundPage() {
    return (
        <section>
            <h1>Page not found</h1>
            <p>
                There's nothing at this address. <Link to="/">Browse spots</Link> instead.
            </p>
        </section>
    );
}
