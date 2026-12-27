/** A button's words, and the same words in the other colour, uncovered from the left as the scroll goes on. */
const Fill = ({ children }: { children: string }) => <><span>{children}</span><span className="fill" aria-hidden="true">{children}</span></>;
export default Fill;
