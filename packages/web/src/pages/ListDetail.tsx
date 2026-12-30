/**
 * `/lists/:id`: THE ADDRESS OF A SHARED LIST, which is its session in the
 * program's place (2026-12-30). It was a page of its own, one line at a time,
 * so the same lines stood in two lists that looked nothing alike. A link sent
 * before still opens: it leads to the place, at that session. The queue of
 * lines nobody has answered yet is `/lists/waiting`.
 */
import { Navigate, useParams } from "react-router-dom";

import { programPlaceHref } from "../lib/program-days";

export default function ListDetail(): JSX.Element {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={id ? programPlaceHref(id) : "/"} replace />;
}
