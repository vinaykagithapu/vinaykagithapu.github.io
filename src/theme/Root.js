import React from 'react';
import {ProgressProvider} from '@site/src/components/Progress';

export default function Root({children}) {
  return <ProgressProvider>{children}</ProgressProvider>;
}
