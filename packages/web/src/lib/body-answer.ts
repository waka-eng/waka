/**
 * HOW WAKA'S BODY ANSWERS A REACTION, AT THE PRESS. A reaction that is a yes gets what
 * "맞아요" gets, one that is a no what "아니에요" gets (`waka-feels`): the same thing said
 * with another control is answered the same way. Under reduced motion it is one still pose.
 */
import type { Feeling } from '../character/gesture';
import type { LineReactionKind } from './line-reactions';
import { wakaFeels } from './waka-feels';

const FELT_AS: Record<LineReactionKind, Feeling> = { moved: 'yes', me: 'yes', try: 'yes', think: 'later', no: 'no' };

export const bodyAnswers = (kind: LineReactionKind): void => wakaFeels(FELT_AS[kind]);
